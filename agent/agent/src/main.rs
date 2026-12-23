mod config;
mod crontab;
mod docker;
mod realtime;
mod supervision;

use config::Config;
use cronfather_client::{Client, RegisterJob};
use crontab::{
    docker_container_ref, docker_job_tag, load_crontab, parse_crontab, parse_crontab_mixed, CronJob,
};
use docker::{BollardDocker, DockerSource, WatchedContainer};
use tracing_subscriber::EnvFilter;

#[tokio::main(flavor = "current_thread")]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::from_default_env().add_directive("info".parse().unwrap()))
        .init();

    if let Err(error) = run().await {
        tracing::error!(%error, "agent failed");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env()?;
    let client = Client::new(&config.master_url, &config.host);
    tracing::info!(
        interval_secs = config.crontab_sync_interval.as_secs(),
        "starting crontab sync loop"
    );

    if let Err(error) = client.register(&config.name).await {
        tracing::warn!(%error, "initial register failed");
    }

    let master_url = config.master_url.clone();
    let host = config.host.clone();
    let (fetch_tx, mut fetch_rx) = tokio::sync::mpsc::channel::<realtime::FetchReply>(8);
    tokio::spawn(async move {
        realtime::maintain_connection(&master_url, &host, Some(fetch_tx)).await;
    });

    if let Some(folder) = config.supervision_folder.clone() {
        let client = client.clone();
        let interval = config.supervision_interval;
        tracing::info!(
            folder = %folder.display(),
            interval_secs = interval.as_secs(),
            "starting supervision ingest loop"
        );
        tokio::spawn(async move {
            loop {
                if let Err(error) = supervision::ingest_supervision_dir(&client, &folder).await {
                    tracing::warn!(%error, folder = %folder.display(), "supervision scan failed");
                }
                tokio::time::sleep(interval).await;
            }
        });
    } else {
        tracing::warn!("CRONFATHER_SUPERVISION_FOLDER is unset, skipping supervision ingest");
    }

    if let Err(error) = sync_once(&config, &client).await {
        tracing::error!(%error, "sync failed");
    }

    loop {
        tokio::select! {
            _ = tokio::time::sleep(config.crontab_sync_interval) => {
                if let Err(error) = sync_once(&config, &client).await {
                    tracing::error!(%error, "sync failed");
                }
            }
            reply = fetch_rx.recv() => {
                let Some(reply) = reply else {
                    return Ok(());
                };
                let result = sync_once(&config, &client)
                    .await
                    .map_err(|error| error.to_string());
                if reply.send(result).is_err() {
                    tracing::warn!("fetch_jobs reply dropped");
                }
            }
        }
    }
}

async fn sync_once(config: &Config, client: &Client) -> Result<(), Box<dyn std::error::Error>> {
    let agent = client.register(&config.name).await?;
    tracing::info!(id = agent.id, host = %agent.host, "registered with master");

    match load_crontab(config.crontab_path.as_deref()).await {
        Ok(loaded) => {
            let jobs = parse_crontab(&loaded.source, loaded.system);
            tracing::info!(
                source = %loaded.origin,
                count = jobs.len(),
                "parsed crontab"
            );
            for job in &jobs {
                register_cron_job(client, job, None).await;
            }
        }
        Err(error) => {
            tracing::warn!(%error, "could not read crontab");
        }
    }

    match BollardDocker::connect() {
        Ok(docker) => match docker.list_watched().await {
            Ok(containers) => {
                tracing::info!(count = containers.len(), "watched docker containers");
                for container in &containers {
                    sync_container_crontab(client, &docker, container).await;
                }
            }
            Err(error) => tracing::warn!(%error, "could not list docker containers"),
        },
        Err(error) => tracing::warn!(%error, "could not connect to docker"),
    }

    Ok(())
}

async fn sync_container_crontab(
    client: &Client,
    docker: &BollardDocker,
    container: &WatchedContainer,
) {
    tracing::info!(
        id = %container.id,
        name = %container.name,
        image = %container.image,
        state = %container.state,
        "container"
    );
    match docker.container_crontab(container).await {
        Ok(source) => {
            let jobs = parse_crontab_mixed(&source);
            tracing::info!(
                name = %container.name,
                count = jobs.len(),
                "parsed container crontab"
            );
            let container_ref = docker_container_ref(&container.name, &container.image);
            for job in &jobs {
                register_cron_job(client, job, Some(&container_ref)).await;
            }
        }
        Err(error) => tracing::warn!(
            name = %container.name,
            %error,
            "could not read container crontab"
        ),
    }
}

async fn register_cron_job(client: &Client, job: &CronJob, container_name: Option<&str>) {
    let script = job.command_path().unwrap_or_else(|| job.command.clone());
    let tag_name = match container_name {
        Some(name) => docker_job_tag(name, "", &script),
        None => job.tag_name(),
    };
    let payload = RegisterJob {
        tag_name,
        crontab: job.schedule.clone(),
        logfile: job.logfile.clone(),
        errorfile: job.errorfile.clone(),
        container_name: container_name.map(str::to_string),
        description: Some(job.command.clone()),
        display_name: Some(job.display_name()),
    };
    match client.register_job(&payload).await {
        Ok(registered) => tracing::info!(
            id = registered.id,
            tag = %registered.tag_name,
            crontab = %registered.crontab,
            "registered job"
        ),
        Err(error) => tracing::warn!(
            tag = %payload.tag_name,
            %error,
            "could not register job"
        ),
    }
}
