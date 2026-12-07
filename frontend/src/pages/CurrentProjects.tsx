import { NavBar } from '../Components.tsx';
import { useState } from "react";

function Dropdown() {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="dropdown-container">
            <button
                className="dropdown-button"
                onClick={() => setIsOpen(!isOpen)}
            >
                Options <span>{isOpen ? "▲" : "▼"}</span>
            </button>

            {isOpen && (
                <div className="dropdown-menu">
                    <button>View</button>
                    <button>Edit</button>
                    <button>Delete</button>
                </div>
            )}
        </div>
    );
}

export function CurrentProjects() {
    return (
        <>
            <NavBar/>
            <div className="project-grid">
                <div className="project-grid-left">
                    
                </div>
                <div className="project-grid-right">
                    <div className="page-title">
                        <h1>
                            View your Project Progress
                        </h1>
                    </div>
                    <div className="user-project-box">
                        <div className="project-title">
                            <h1>
                                Project title
                            </h1>
                            <Dropdown/>
                        </div>
                        <div className="project-completion">
                            <div className="completion-left">
                                <h3>
                                    Milestones: 4/6
                                </h3>
                            </div>
                            <div className="completion-right">
                                <h3>
                                    Completion status: 30%
                                </h3>
                            </div>
                        </div>
                        <div className="progress-container">
                            <div className="progress-bar">
                                <div
                                className="progress-fill"
                                style={{ width: `${(2 / 3) * 100}%` }}
                                />
                            <div className="milestone-marker" style={{ left: "33.33%" }} />
                            <div className="milestone-marker" style={{ left: "66.66%" }} />
                        </div>
                        </div>
                        <p>2 / 3 milestones completed</p>
                        <div className="milestone-completions">
                            <div>
                                <h2>
                                    Milestones Completed:
                                </h2>
                                <div className="milestone-list">
                                    <h3> - Research </h3> 
                                    <h3> - Observe </h3>
                                </div>
                            </div>
                            <div>
                                <h2>
                                    Milestones remaining:
                                </h2>
                                <div className="milestone-list">
                                    <h3> - Publish result </h3>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    )
}