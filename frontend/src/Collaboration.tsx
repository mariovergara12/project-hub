import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { EmptyState, PageHeading, PageLoading, StatusBadge } from './ui';
import { api } from './api';
import { ApiError } from './lib/api-client';
import { refreshResources, useResource } from './use-resource';
import { ConfirmDialog } from './ConfirmDialog';
import { useMutation } from './use-mutation';
import type { ApplicationRecord, Me, Page, Project, ProjectApplications, Team } from './types';

function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
    const description = title === 'My Applications' ? 'Track your applications and take the next step toward your next team.' : title === 'Review applications' ? 'Meet the people interested in joining your project.' : 'The people bringing this project to life.';
    return <PageHeading eyebrow="Collaboration" title={title} description={description} actions={children && <nav className="subnav" aria-label="Project navigation">{children}</nav>} />;
}

function StatusFilter() {
    const [params, setParams] = useSearchParams();
    return <label className="status-filter">Application status<select value={params.get('status') || ''} onChange={event => setParams(event.target.value ? { status: event.target.value } : {})}>
        <option value="">All statuses</option>
        {['pending','accepted','rejected','withdrawn'].map(status => <option key={status} value={status}>{status}</option>)}
    </select></label>;
}

function Pager({ next }: { next: string | null }) {
    const [params, setParams] = useSearchParams();
    return <nav aria-label="Result pages" className="pagination">
        {params.has('cursor') && <button onClick={() => { const value = new URLSearchParams(params); value.delete('cursor'); setParams(value); }}>First page</button>}
        {next && <button onClick={() => { const value = new URLSearchParams(params); value.set('cursor', next); setParams(value); }}>Next page</button>}
    </nav>;
}

function usePageQuery() {
    const [params] = useSearchParams();
    const query = new URLSearchParams({ limit: '10' });
    for (const name of ['status','cursor']) if (params.get(name)) query.set(name, params.get(name)!);
    return query.toString();
}

function ApplicationNotice({ item }: { item: ApplicationRecord }) {
    if (item.status === 'rejected') return <section className="application-decision" aria-label="Application decision">
        <p className="eyebrow">An update on your application</p><h3>Thank you for applying</h3>
        <p>Thank you for your interest in <strong>{item.project.title}</strong>. After reviewing your application, the project owner has decided not to move forward at this time.</p>
        {item.decision_note && <div className="decision-note"><h4>A note from the project owner</h4><p>{item.decision_note}</p></div>}
        <p>We appreciate the time you’ve taken to apply and encourage you to explore other projects that match your interests.</p>
        <Link className="button" to="/main">Explore other projects</Link><p className="form-note">This decision is final for this application.</p>
    </section>;
    if (item.status === 'accepted') return <section className="application-decision application-welcome" aria-label="Application decision"><p className="eyebrow">You’re on the team</p><h3>Your application was accepted</h3><p>You’re ready to collaborate. Find the team and task manager in My teams.</p><Link className="button button-primary" to="/my-teams">View your current teams</Link><p className="form-note">Leaving or removal ends team access. Rejoining is not available yet.</p></section>;
    return null;
}

export function ProjectParticipation({ project }: { project: Project }) {
    const mine = useResource<Page<ApplicationRecord>>(`/me/applications?project_id=${encodeURIComponent(project.id)}&limit=1`);
    const mutation = useMutation();
    const [submitted, setSubmitted] = useState(false);
    const current = mine.data?.items[0];
    const full = project.max_members !== null && project.member_count >= project.max_members;
    const canSubmit = project.status === 'open' && !full && (!current || current.status === 'withdrawn');
    function apply(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const message = String(new FormData(event.currentTarget).get('message') || '').trim();
        void mutation.run(signal => api.post(`/projects/${project.id}/applications`, { message: message || null }, signal), () => { setSubmitted(true); mine.reload(); refreshResources(['/me/applications', '/me/notifications']); });
    }
    return <section className="application-panel" aria-label="Your project application">
        <h3>Your application</h3>
        {submitted && <p className="application-sent" role="status">Application sent. The project owner has been notified. You can track the decision in <Link to="/my-applications">My applications</Link>.</p>}
        {mine.loading && <PageLoading>Loading your application…</PageLoading>}
        {mine.error && <p role="alert">{mine.error.message} <button onClick={mine.reload}>Retry application</button></p>}
        {mine.data && <>
            {current && <><p>Application status: <StatusBadge status={current.status} /></p><p className="project-description">{current.message}</p></>}
            {current?.status === 'pending' && <button disabled={mutation.pending} onClick={() => void mutation.run(signal => api.patch(`/applications/${current.id}/withdraw`, {}, signal), mine.reload)}>{mutation.pending ? 'Withdrawing…' : 'Withdraw application'}</button>}
            {current && <ApplicationNotice item={current} />}
            {canSubmit && <form onSubmit={apply}>
                <fieldset disabled={mutation.pending} className="profile-fields"><legend>{current ? 'Resubmit application' : 'Apply to this project'}</legend>
                    <label>Application message (optional)<textarea name="message" maxLength={2000} rows={3} defaultValue={current?.message || ''} /></label>
                    <p>Your message is visible to you and the project owner.</p>
                    <button type="submit">{mutation.pending ? 'Submitting…' : current ? 'Resubmit application' : 'Apply to project'}</button>
                </fieldset>
            </form>}
            {!canSubmit && (!current || current.status === 'withdrawn') && <p>{project.status !== 'open' ? 'Applications are closed for this project.' : 'This team is full.'}</p>}
        </>}
        {mutation.error && <p role="alert">{mutation.error}</p>}
    </section>;
}

export function MyApplications() {
    const query = usePageQuery();
    const applications = useResource<Page<ApplicationRecord>>(`/me/applications?${query}`);
    const mutation = useMutation();
    return <main className="app-page">
        <PageHeader title="My Applications" />
        <div className="list-toolbar"><StatusFilter /></div>
        {applications.loading && <PageLoading>Loading your applications…</PageLoading>}
        {applications.error && <p role="alert">{applications.error.message} <button onClick={applications.reload}>Retry applications</button></p>}
        {applications.data?.items.length === 0 && <EmptyState title="Your next collaboration starts here" description="Find an open project and send an application to introduce yourself."><Link className="button" to="/main">Explore projects</Link></EmptyState>}
        <div className="project-cards application-cards">{applications.data?.items.map(item => <article className="project-card" key={item.id}>
            <h2>{item.project.title}</h2>
            <p>Application status: <StatusBadge status={item.status} /> · Project: {item.project.status.replaceAll('_',' ')}</p>
            <p className="project-description">{item.message || 'No message included.'}</p>
            {item.project.status === 'open' && <Link to={`/projects/${item.project.id}`}>View project</Link>}
            {item.status === 'pending' && <button disabled={mutation.pending} onClick={() => void mutation.run(signal => api.patch(`/applications/${item.id}/withdraw`, {}, signal), applications.reload)}>Withdraw application</button>}
            {item.status === 'withdrawn' && item.project.status === 'open' && <p>Open the project to resubmit if there is space.</p>}
            <ApplicationNotice item={item} />
        </article>)}</div>
        <p className="section-note">Private project details and rosters are available only to their owner and current members.</p>
        {mutation.error && <p role="alert">{mutation.error}</p>}
        {applications.data && <Pager next={applications.data.next_cursor} />}
    </main>;
}

export function ProjectApplicants() {
    const { projectId = '' } = useParams();
    return <ApplicantList key={projectId} projectId={projectId} />;
}

function ApplicantList({ projectId }: { projectId: string }) {
    const query = usePageQuery();
    const applications = useResource<ProjectApplications>(`/projects/${encodeURIComponent(projectId)}/applications?${query}`);
    const mutation = useMutation();
    const [rejection, setRejection] = useState<ApplicationRecord | null>(null);
    const [rejectionNote, setRejectionNote] = useState('');
    const projectStatus = applications.data?.project.status;
    function decide(item: ApplicationRecord, status: 'accepted' | 'rejected') {
        const body = status === 'rejected' ? { status, note: rejectionNote.trim() || null } : { status };
        void mutation.run(signal => api.patch(`/applications/${item.id}/decision`, body, signal), () => { setRejection(null); refreshResources(['/me/teams', '/me/projects', '/me/notifications', '/projects', `/projects/${projectId}`, `/projects/${projectId}/members`]); applications.reload(); });
    }
    return <main className="app-page">
        <PageHeader title="Review applications"><><Link to={`/projects/${projectId}`}>Project details</Link><Link to={`/projects/${projectId}/team`}>Team</Link></></PageHeader>
        <div className="list-toolbar"><StatusFilter /></div>
        {applications.loading && <PageLoading>Loading applicants…</PageLoading>}
        {applications.error && <p role="alert">{applications.error.message} <button onClick={applications.reload}>Retry applicants</button></p>}
        {applications.data && <>
            <h2>{applications.data.project.title}</h2>
            {applications.data.project.status !== 'open' && <p>Acceptance requires an open project. Archived projects are read-only.</p>}
            {applications.data.items.length === 0 && <p>No applications to review.</p>}
            <div className="project-cards application-cards">{applications.data.items.map(item => <article className="project-card" key={item.id}>
                <h3>{item.applicant.display_name || 'Applicant'}</h3>
                <p>{item.applicant.role}{item.applicant.faculty_verified ? ' · Verified faculty' : ''} · <StatusBadge status={item.status} /></p>
                <p className="project-description">{item.message || 'No message included.'}</p>
                {item.status === 'pending' && <fieldset disabled={mutation.pending || projectStatus === 'archived'}><legend>Review {item.applicant.display_name || 'applicant'}</legend>
                    <button className="button-primary" disabled={projectStatus !== 'open'} onClick={() => decide(item, 'accepted')}>Accept {item.applicant.display_name || 'applicant'}</button>
                    <button className="button-danger" onClick={() => { setRejectionNote(''); setRejection(item); }}>Reject {item.applicant.display_name || 'applicant'}</button>
                </fieldset>}
            </article>)}</div>
            <Pager next={applications.data.next_cursor} />
        </>}
        {mutation.pending && <PageLoading>Saving decision…</PageLoading>}
        {rejection && <ConfirmDialog title="Send an application update?" description="The applicant will receive a polite rejection notice. This decision is final for this application." confirmLabel="Confirm rejection" pending={mutation.pending} error={mutation.error} cancel={() => setRejection(null)} confirm={() => decide(rejection, 'rejected')}>
            <label>A note for the applicant (optional)<textarea rows={3} maxLength={1000} disabled={mutation.pending} value={rejectionNote} onChange={event => setRejectionNote(event.target.value)} placeholder="Thank you for your interest. We have filled the remaining role on this team." /></label>
        </ConfirmDialog>}
        {mutation.error && !rejection && <p role="alert">{mutation.error}</p>}
    </main>;
}

export function ProjectTeam() {
    const { projectId = '' } = useParams();
    return <TeamList key={projectId} projectId={projectId} />;
}

function TeamList({ projectId }: { projectId: string }) {
    const [params] = useSearchParams();
    const query = new URLSearchParams({ limit: '20' });
    if (params.get('cursor')) query.set('cursor', params.get('cursor')!);
    const roster = useResource<Team>(`/projects/${encodeURIComponent(projectId)}/members?${query}`);
    const me = useResource<Me>('/me');
    const mutation = useMutation();
    const navigate = useNavigate();
    const [removal, setRemoval] = useState<{ id: string; name: string } | null>(null);
    const owner = roster.data?.project.owner_id === me.data?.id;
    const archived = roster.data?.project.status === 'archived';
    function remove(userId: string) {
        void mutation.run(signal => api.delete(`/projects/${projectId}/members/${userId}`, signal), () => {
            setRemoval(null);
            refreshResources(['/me/teams', '/me/projects', '/projects', `/projects/${projectId}`]);
            if (userId === me.data?.id) navigate('/my-teams'); else roster.reload();
        });
    }
    return <main className="app-page">
        <PageHeader title="Project team"><><Link to={`/projects/${projectId}`}>Project details</Link><Link to={`/projects/${projectId}/tasks`}>Task manager</Link><Link to={`/projects/${projectId}/milestones`}>Milestones</Link></></PageHeader>
        {roster.loading && <PageLoading>Loading team…</PageLoading>}
        {roster.error && <p role="alert">{roster.error instanceof ApiError && [403,404].includes(roster.error.status) ? 'The team is unavailable or restricted to the owner and current members.' : roster.error.message} <button onClick={roster.reload}>Retry team</button></p>}
        {me.error && <p role="alert">{me.error.message} <button onClick={me.reload}>Retry account</button></p>}
        {roster.data && <>
            <div className="team-summary"><h2>{roster.data.project.title}</h2>
            <p>{roster.data.member_count} {roster.data.member_count === 1 ? 'member' : 'members'}{roster.data.max_members === null ? ' · No capacity limit' : ` / ${roster.data.max_members} capacity`} · Includes the owner.</p></div>
            {roster.data.project.status === 'archived' && <p>Archived teams are read-only.</p>}
            <ul className="team-list">{roster.data.items.map(item => <li key={item.user.id}>
                <span className="member-avatar" aria-hidden="true">{(item.user.display_name || 'Team member').split(' ').map(part => part[0]).slice(0, 2).join('')}</span><div><h3>{item.user.display_name || 'Team member'}{item.is_owner ? ' · Owner' : ''}</h3>
                <p>{item.user.role}{item.user.faculty_verified ? ' · Verified faculty' : ''}</p></div>
                {!item.is_owner && !archived && (owner || item.user.id === me.data?.id) && <button disabled={mutation.pending} onClick={() => setRemoval({ id: item.user.id, name: item.user.display_name || 'this member' })}>{item.user.id === me.data?.id ? 'Leave team' : `Remove ${item.user.display_name || 'member'}`}</button>}
            </li>)}</ul>
            <p className="section-note">Leaving or removal keeps the application decision as history. It cannot be used to rejoin.</p>
            <Pager next={roster.data.next_cursor} />
        </>}
        {removal && <ConfirmDialog title={removal.id === me.data?.id ? 'Leave this team?' : `Remove ${removal.name}?`} description="This ends team access. The application decision stays in history and cannot be used to rejoin." confirmLabel={removal.id === me.data?.id ? 'Confirm leave' : 'Confirm removal'} pending={mutation.pending} error={mutation.error} cancel={() => setRemoval(null)} confirm={() => remove(removal.id)} />}
        {mutation.pending && <PageLoading>Updating team…</PageLoading>}
        {mutation.error && !removal && <p role="alert">{mutation.error}</p>}
    </main>;
}
