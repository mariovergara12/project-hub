import { NavBar } from "../Components"
import { useEffect, useState } from "react";
import { supabase } from '../lib/supabase';
import { getData } from "../api";

export function Projects() {
    type project = {
            id: string;
            title: string;
            description: string;
            project_type: string;
            status: string;
            weekly_hours: number;
            minimum_experience_years: number;
            max_members: number;
            member_count: number;
            owner: {
                id: string;
                display_name: string;
                role: string;
                faculty_verified: boolean;
            }
            skills: {
                id: string;
                name: string;
                required: boolean;
            }[]
            interests:
            {
                id: string;
            }[]
    }

    type projectResponse = {
        items: project[];
    }

type ApplicationItem = {
    id: string;
    project: {
        id: string;
        title: string;
        status: string;
        owner_id: string;
    };
    applicant: {
        id: string;
        display_name: string;
        role: string;
        faculty_verified: boolean;
    };
    message: string;
    decision_note: string;
    status: string;
};

// type Application = {
//     items: ApplicationItem[];
// };


    const [userProjects, setUserProjects] = useState<projectResponse|null>(null);
    const [projectApplications, setProjectApplications] = useState<Record<string, ApplicationItem[]>>({});

        useEffect(() => {
    async function loadProjects() {
        try {
            const { data, error: sessionError } = await supabase.auth.getSession();

            if (sessionError) throw sessionError;
            if (!data.session) throw new Error('Please log in');

            const sessionToken = data.session.access_token;

            // Load user's projects
            const response: projectResponse = await getData('/me/projects', sessionToken);

            setUserProjects(response);

            // Load applications for each project
            const applications = await Promise.all(
                response.items.map(async (project) => {
                    const applicationData = await getData(`/projects/${project.id}/applications`, sessionToken);
                    return {
                        projectId: project.id,
                        applications: applicationData.items
                    };
                })
            );

            // Organize applications by project ID
            const applicationsMap = Object.fromEntries(
                applications.map(item => [
                    item.projectId,
                    item.applications
                ])
            );

            setProjectApplications(applicationsMap);

        } catch (cause) {
            console.error(cause);
        }
    }

    loadProjects();
}, []);


    return (
        <>
            <NavBar/>
            <div className="user-projects-grid">
                <div/>

                <div className="user-center">
                    <div className="page-title">
                        <h1> Your Projects </h1>
                    </div>


                    <div>
                        {userProjects?.items.map((item) => (
                            <div className="user-app-box">
                                <div className="user-top-columns">
                                    <div/>
                                    <div>
                                        <h1 key={item.id}> {item.title} </h1>
                                    </div>
                                    <div className="user-top-right">
                                        <h2 > Team members: {item.member_count}/{item.max_members} </h2>
                                        <h2> # of applications: {projectApplications[item.id]?.length ?? 0} </h2>
                                    </div>
                                </div>
                                <hr/>
                                <div className="user-bottom-columns">
                                    {projectApplications[item.id]?.map(application => (
                                        <div className="project-application-card">
                                            <div className="application-title">
                                                <h1>
                                                    {application.applicant.display_name}
                                                </h1>
                                            </div>
                                            <div className="application-divider"/>
                                            <div className="application-description">
                                                {application.message}
                                            <div/>
                                            <button className="application-menu-button"> ⋮ </button>
                                            <div className="application-buttons"> 
                                                <button> View </button>
                                                <button> Reject </button>
                                            </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                    </div>
                <div/>
            </div>
        </>
    )
}

export default Projects