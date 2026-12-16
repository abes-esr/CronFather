mod config;
mod crontab;
mod docker;

use config::Config;
use cronfather_client::{Client, RegisterJob};
use crontab::{load_crontab, parse_crontab, CronJob};
use docker::{BollardDocker, DockerSource};
use tracing_subscriber::EnvFilter;

#[tokio::main]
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

    loop {
        if let Err(error) = sync_once(&config, &client).await {
            tracing::error!(%error, "sync failed");
        }
        tokio::time::sleep(config.crontab_sync_interval).await;
    }
}

async fn sync_once(config: &Config, client: &Client) -> Result<(), Box<dyn std::error::Error>> {
    let agent = client.register(&config.name, &config.scope).await?;
    tracing::info!(id = agent.id, host = %agent.host, scope = %agent.scope, "registered with master");

    match load_crontab(config.crontab_path.as_deref()).await {
        Ok(loaded) => {
            let jobs = parse_crontab(&loaded.source, loaded.system);
            tracing::info!(
                source = %loaded.origin,
                count = jobs.len(),
                "parsed crontab"
            );
            for job in &jobs {
                register_cron_job(client, job).await;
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
                    tracing::info!(
                        id = %container.id,
                        name = %container.name,
                        state = %container.state,
                        "container"
                    );
                }
            }
            Err(error) => tracing::warn!(%error, "could not list docker containers"),
        },
        Err(error) => tracing::warn!(%error, "could not connect to docker"),
    }

    Ok(())
}

async fn register_cron_job(client: &Client, job: &CronJob) {
    let payload = RegisterJob {
        tag_name: job.tag_name(),
        crontab: job.schedule.clone(),
        logfile: job.logfile.clone(),
        errorfile: job.errorfile.clone(),
        description: Some(job.command.clone()),
        display_name: Some(job.display_name()),
        supervision_file: None,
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
