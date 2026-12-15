// Libs
import {db} from "@/database/database";

// Data
export async function getApplications(): Promise<Application[]> {
    return await db`SELECT * FROM applications ORDER BY name ASC;`;
}

export async function getApplication(id: number): Promise<Application | null> {
    const [application] = await db<Application[]>`SELECT * FROM applications WHERE id = ${id};`;
    return application ?? null;
}

export async function getApplicationDetails(id: number): Promise<ApplicationDetails | null> {
    const [application] = await db<ApplicationDetails[]>`
        SELECT
            applications.id,
            applications.name,
            applications.color,
            COUNT(jobs.id)::int AS job_count
        FROM applications
        LEFT JOIN jobs ON jobs.application_id = applications.id
        WHERE applications.id = ${id}
        GROUP BY applications.id, applications.name, applications.color;
    `;
    return application ?? null;
}

export async function createApplication(name: string, color: string | null): Promise<Application> {
    const [app] = await db<Application[]>`
        INSERT INTO applications (name, color)
        VALUES (${name}, ${color})
        RETURNING *;
    `;
    if (!app) {
        throw new Error("Application not created");
    }
    return app;
}

export async function updateApplication(id: number, name: string, color: string | null): Promise<Application | null> {
    const [app] = await db<Application[]>`
        UPDATE applications
        SET name = ${name}, color = ${color}
        WHERE id = ${id}
        RETURNING *;
    `;
    return app ?? null;
}

export async function deleteApplication(id: number): Promise<Application | null> {
    const [existing] = await db<Application[]>`
        SELECT * FROM applications WHERE id = ${id};
    `;
    if (!existing) {
        return null;
    }

    const [job] = await db`SELECT id FROM jobs WHERE application_id = ${id} LIMIT 1`;
    if (job) {
        throw new Error("Application has jobs");
    }

    await db`DELETE FROM applications WHERE id = ${id};`;
    return existing;
}


// Types
export interface Application {
    id: number;
    name: string;
    color: string | null;
};

export interface ApplicationDetails extends Application {
    job_count: number;
};
