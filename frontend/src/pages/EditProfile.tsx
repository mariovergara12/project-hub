// import { useNavigate } from 'react-router-dom';
import { NavBar } from '../Components';
import { supabase } from '../lib/supabase';
import { useState, useEffect } from 'react';
import { getData, patchData } from '../api';


export function EditProfile() {
    type Profile = {
        display_name: string;
        university: string;
        major: string;
        department: string;
        bio: string;
        availability_hours: number;
        learning_goals: string;
        experience_years: number;
    };

    type ProfileResposne = {
        id: string;
        role: string;
        profile: Profile;
        skills: {
            id: string;
            name: string;
        }[]
        interests: {
            id: string;
            name: string;
        }[]
    };

    type Interest = {
        id: string;
        name: string;
    }

    type InterestResponse = {
        items: Interest[];
    }

    type Skills = {
        id: string;
        name: string;
    }



    const [profile, setProfile] = useState<ProfileResposne | null>(null);
    const [formData, setFormData] = useState<Profile | null>(null);

    useEffect(() => {
        async function loadProfile() {
            try {
                const { data, error: sessionError } = await supabase.auth.getSession();
                if (sessionError) throw sessionError;
                if (!data.session) throw new Error('Please log in');
                const sessionToken = data.session.access_token;
                const response = await getData('/me', sessionToken);

                setProfile(response);
                setFormData(response.profile);

            } catch (cause) {
                console.error(cause);
            }
        }
        loadProfile();
    }, []);

    const [interest, setInterest] = useState<InterestResponse | null>(null);

    useEffect(() => {
        async function loadInterests() {
            const hardlimit = 100;
            try {
                const { data, error: sessionError } = await supabase.auth.getSession();
                if (sessionError) throw sessionError;
                if (!data.session) throw new Error ('Please log in');
                const sessionToken = data.session.access_token;
                const response = await getData(`/interests?limit=${hardlimit}`, sessionToken);

                setInterest(response);                
            } catch (cause) {
                console.error(cause);
            }
        }
        loadInterests();
    }, []);

    const [skills, setSkills] = useState<Skills[]>([]);
    const [userSkills, setUserSkills] = useState<Skills[]> ([]);
    const [newSkill, setNewSkill] = useState('');

    useEffect(() => {
        async function loadSkills() {
            const hardlimit = 100;
            try {
                const { data, error: sessionError } = await supabase.auth.getSession();
                if (sessionError) throw sessionError;
                if (!data.session) throw new Error ('Please log in');
                const sessionToken = data.session.access_token;
                const response = await getData(`/skills?limit=${hardlimit}`, sessionToken);
                const userResponse = await getData('/me', sessionToken);

                setSkills(response.items);
                setUserSkills(userResponse.skills);

            } catch (cause) {
                console.error(cause);
            }
        }
        loadSkills();
    }, []);


    function toggleSkill(skill: Skills) {
    setUserSkills(prev => {
        const alreadySelected = prev.some(
            selected => selected.id === skill.id
        );

        if (alreadySelected) {
            return prev.filter(selected => selected.id !== skill.id);
        }

        return [...prev, skill];
    });
}


    function toggleInterest(interest: Interest) {
        setUserInterests(prev => {
            const alreadySelected = prev.some(
                selected => selected.id === interest.id
            );

            if (alreadySelected) {
                return prev.filter(selected => selected.id !== interest.id);
            }

            return [...prev, interest]
        })
    }


async function handleAddSkill() {
    const skillName = newSkill.trim();

    if (!skillName) return;

    // Prevent duplicate skills
    const existingSkill = skills.find(
        skill => skill.name.toLowerCase() === skillName.toLowerCase()
    );

    if (existingSkill) {
        toggleSkill(existingSkill);
        setNewSkill('');
        return;
    }

    try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session) throw new Error ('Please log in');
        const sessionToken = data.session.access_token;
        const response = await fetch('https://project-hub-api-ruby.vercel.app/skills', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${sessionToken}`,
            },
            body: JSON.stringify({
                name: skillName
            })
        });


        if (!response.ok) {
            throw new Error('Failed to create skill');
        }


        const newSkillData: Skills = await response.json();

        // Add the returned skill to available skills
        setSkills(prev => [...prev, newSkillData]);

        // Automatically select the newly created skill
        setUserSkills(prev => [...prev, newSkillData]);

        setNewSkill('');

    } catch (error) {
        console.error('Error adding skill:', error);
    }
}

const saveSkills = async () => {
    const skillsToSave = userSkills.map(skill => skill.id);

    try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session) throw new Error ('Please log in');
        const sessionToken = data.session.access_token;

        const response = await fetch("https://project-hub-api-ruby.vercel.app/me/skills", {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${sessionToken}`,
            },
            body: JSON.stringify({
                skill_ids: skillsToSave
            })
        });

        if (!response.ok) {
            throw new Error("Failed to update skills");
        }
        } catch (cause) {
            console.error(cause);
    }
};




    async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
) {
    event.preventDefault();

    if (!profile || !formData) return;

    try {
        const changes: Partial<Profile> = {};

        for (const key of Object.keys(formData) as (keyof Profile)[]) {
            if (formData[key] !== profile.profile[key]) {
                changes[key] = formData[key] as never;
            }
        }

        if (Object.keys(changes).length === 0) {
            console.log('No changes to save.');
            return;
        }

        const { data, error: sessionError } =
            await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!data.session) throw new Error('Please log in again');

        const sessionToken = data.session.access_token;

        const response = await patchData('/me/profile', sessionToken, changes);

        setProfile(response);
        setFormData(response);

        console.log('Profile updated:', response);

    } catch (cause) {
        console.error('Could not update profile:', cause);
    }
}

const [userInterests, setUserInterests] = useState<Interest[]>([]);



    useEffect(() => {
        async function loadUserInterests() {
            try {
                const { data, error: sessionError } = await supabase.auth.getSession();
                if (sessionError) throw sessionError;
                if (!data.session) throw new Error ('Please log in');
                const sessionToken = data.session.access_token;
                const response = await getData("/me", sessionToken);

                setUserInterests(response.interests);                
            } catch (cause) {
                console.error(cause);
            }
        }
        loadUserInterests();
    }, []);


async function handleSaveInterests() {
    try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!data.session) throw new Error ('Please log in');
        const sessionToken = data.session.access_token;

        const response = await fetch("https://project-hub-api-ruby.vercel.app/me/interests", {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${sessionToken}`,
            },
            body: JSON.stringify({
                interest_ids: userInterests.map(interest => interest.id)
            })
        });

        if (!response.ok) {
            throw new Error('Failed to update interests');
        }

    } catch (error) {
        console.error('Error saving interests:', error);
    }
}


    return (
        <>
        <NavBar />

        <div className="edit-profile-container">
            <div />

            <div className="edit-profile-center">
                <div className="page-title">
                    <h1>Edit Profile</h1>
                    <h2>Keep your background and collaboration preferences up to date.</h2>
                </div>

                <form onSubmit={handleSubmit}>
                    {!formData ? (
                        <p> Loading profile...</p>
                        ) : (
                        <div className="edit-profile-box">
                            <div className="edit-profile-box-container">
                                <div className="edit-section">
                                    <h2>Personal Information</h2>
                                    <h3>Display Name</h3>
                                    <div className="create-project-input">
                                        <input type="text" value={formData.display_name} onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                display_name: e.target.value
                                            })}/>
                                    </div>
                                    <h3>University</h3>
                                    <div className="create-project-input">
                                        <input type="text" value={formData.university} onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                university: e.target.value
                                            })}/>
                                    </div>
                                    <h3>Major</h3>
                                    <div className="create-project-input">
                                        <input type="text" value={formData.major} onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                major: e.target.value
                                            })}/>
                                    </div>
                                    <h3>Bio</h3>
                                    <div className="create-project-input">
                                        <input value={formData.bio} onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                bio: e.target.value
                                            })}/>
                                    </div>

                                    <h3>Learning Goals</h3>
                                    <div className="create-project-input">
                                        <input value={formData.learning_goals} onChange={(e) =>
                                            setFormData({
                                                ...formData,
                                                learning_goals: e.target.value
                                            })}
                                        />
                                    </div>
                                </div>
                                <div className="edit-section">
                                    <h2>Collaboration Preferences</h2>
                                    <h3>Availability (hours per week)</h3>
                                    <div className="create-project-input">
                                        <input type="number" min="0" step="1" value={formData.availability_hours} onChange={(e) => {
                                            const value = e.target.valueAsNumber;
                                            if (Number.isInteger(value) && value >= 0) {
                                                setFormData({
                                                    ...formData,
                                                    availability_hours: value
                                                });
                                            }
                                        }}/>
                                    </div>
                                    <h3>Experience (years)</h3>
                                    <div className="create-project-input">
                                        <input type="number" min="0" step="1" value={formData.experience_years} onChange={(e) => {
                                            const value = e.target.valueAsNumber;
                                            if(Number.isInteger(value) && value >= 0) {
                                                setFormData({
                                                    ...formData,
                                                    experience_years: value
                                                });
                                            }
                                        }}/>
                                    </div>

                                    {/* left alone */}
                                    <h3>Skills</h3>
                                    <div className="create-project-input-2">
                                        <input type="text" placeholder='Enter a skill...' value={newSkill} onChange={(e) => setNewSkill(e.target.value)}/>
                                        <div className="app-button-2">
                                            <button type="button" onClick={handleAddSkill}> Add Skill </button>
                                            <button type="button" onClick={saveSkills}> Save Skills </button>
                                        </div>
                                    </div>
                                    <div>

                                        {skills.map((item) => (
                                            <label className="skills-checkbox">
                                                <input type="checkbox" checked={userSkills.some(selected => selected.id === item.id )}
                                                onChange={() => toggleSkill(item)}
                                                />
                                                <span key={item.id}> {item.name} </span>
                                            </label>
                                        ))}
                                    </div>

                                    {/* left alone */}
                                    <h3>Interests</h3>
                                    {interest?.items.map((item) => (
                                        <label className="skills-checkbox">
                                            <input type="checkbox" checked={userInterests.some(selected => selected.id === item.id)}
                                            onChange={() => toggleInterest(item)}/>
                                            <span key={item.id}> {item.name} </span>
                                        </label>
                                    ))}
                                    <div className="app-button-2">
                                        <button type="button" onClick={handleSaveInterests}> Save Interests </button>
                                    </div>

                                </div>
                            </div>
                            <div className="app-button create-btn btn-adj">
                                <button type="submit">Submit</button>
                            </div>
                        </div>
                    )}
                </form>
            </div>
            <div />
        </div>
        </>

        
    )
}

export default EditProfile