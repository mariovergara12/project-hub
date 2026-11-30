// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProjectTasks } from '../src/Tasks';
import { ApiError } from '../src/lib/api-client';
import type { ProjectTask, TaskPage } from '../src/types';

const mocks=vi.hoisted(()=>({user:'owner',resource:vi.fn(),reload:vi.fn(),post:vi.fn(),patch:vi.fn(),remove:vi.fn()}));
vi.mock('../src/auth-context',()=>({useAuth:()=>({session:{user:{id:mocks.user}}})}));
vi.mock('../src/api',()=>({api:{post:mocks.post,patch:mocks.patch,delete:mocks.remove}}));
vi.mock('../src/use-resource',()=>({useResource:mocks.resource,refreshResources:vi.fn()}));
const assignee={id:'member',display_name:'Jordan Brooks',role:'student' as const,faculty_verified:false};
const task:ProjectTask={id:'task-a',project_id:'project-a',title:'Volunteer dashboard',description:'Design the first screen',due_date:'2026-12-04',status:'todo',assignee,created_at:'',updated_at:''};
const page:TaskPage={project:{id:'project-a',owner_id:'owner',title:'Campus garden',status:'open'},items:[task],next_cursor:null,progress:{total:1,todo:1,in_progress:0,completed:0}};
function setup(value=page){mocks.resource.mockImplementation(path=>({data:path.includes('/members?')?{items:[{user:assignee,is_owner:false}],next_cursor:null}:value,loading:false,reload:mocks.reload}));}
function show(){return render(<MemoryRouter initialEntries={['/projects/project-a/tasks']}><Routes><Route path="/projects/:projectId/tasks" element={<ProjectTasks/>}/></Routes></MemoryRouter>);}
beforeEach(()=>{vi.resetAllMocks();mocks.user='owner';setup();HTMLDialogElement.prototype.showModal=vi.fn(function(this:HTMLDialogElement){this.open=true;});HTMLDialogElement.prototype.close=vi.fn(function(this:HTMLDialogElement){this.open=false;});});
afterEach(cleanup);
it('lets the owner assign a task and preserves the selected calendar day',async()=>{
    mocks.post.mockResolvedValue(task);show();const user=userEvent.setup();
    await user.click(screen.getByRole('button',{name:'New task'}));
    await user.type(screen.getByLabelText('Task title'),'  Interview volunteers  ');
    await user.selectOptions(screen.getByLabelText('Assign to'),'member');
    await user.type(screen.getByLabelText('Due date (optional)'),'2026-12-04');
    await user.click(screen.getByRole('button',{name:'Create task'}));
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/projects/project-a/tasks',{title:'Interview volunteers',description:null,due_date:'2026-12-04',assignee_id:'member',status:'todo'},expect.any(AbortSignal));
    expect(screen.getByRole('status').textContent).toContain('notified');
});
it('keeps a failed owner edit and assignment available for retry',async()=>{
    mocks.patch.mockRejectedValue(new Error('The assignee left the team'));show();const user=userEvent.setup();
    await user.click(screen.getByRole('button',{name:'Edit Volunteer dashboard'}));
    await user.clear(screen.getByLabelText('Description (optional)'));
    await user.click(screen.getByRole('button',{name:'Save task'}));
    expect(screen.getByRole('alert').textContent).toContain('left the team');
    expect((screen.getByLabelText('Assign to') as HTMLSelectElement).value).toBe('member');
    expect(mocks.reload).not.toHaveBeenCalled();
});
it('allows assignees to change only status and shows personal filtering',async()=>{
    mocks.user='member';mocks.patch.mockResolvedValue(task);show();const user=userEvent.setup();
    expect(screen.queryByRole('button',{name:'New task'})).toBeNull();
    expect(screen.queryByRole('button',{name:/Edit|Delete/})).toBeNull();
    expect(screen.getByText('Assigned to you')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Status for Volunteer dashboard'),'completed');
    expect(mocks.patch).toHaveBeenCalledExactlyOnceWith('/tasks/task-a',{status:'completed'},expect.any(AbortSignal));
    await user.click(screen.getByRole('checkbox',{name:'Only my tasks'}));
    expect(mocks.resource).toHaveBeenLastCalledWith('/projects/project-a/tasks?limit=50&assigned_to_me=true');
});
it('keeps other members task cards readable without status controls',()=>{
    mocks.user='different-member';show();
    expect(screen.getByRole('heading',{name:'Volunteer dashboard'})).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button',{name:/New task|Edit|Delete/})).toBeNull();
});
it('prevents duplicate writes while a status request is pending and aborts on exit',async()=>{
    mocks.patch.mockReturnValue(new Promise(()=>{}));const view=show();
    await userEvent.setup().selectOptions(screen.getByLabelText('Status for Volunteer dashboard'),'in_progress');
    expect((screen.getByLabelText('Status for Volunteer dashboard') as HTMLSelectElement).disabled).toBe(true);
    expect(mocks.patch).toHaveBeenCalledTimes(1);const signal=mocks.patch.mock.calls[0][2];view.unmount();expect(signal.aborted).toBe(true);
});
it.each(['completed','archived'] as const)('makes a %s project read-only',status=>{
    setup({...page,project:{...page.project,status}});show();
    expect(screen.getByText(`This project is ${status}. Tasks are read-only.`)).toBeTruthy();
    expect(screen.queryByRole('button',{name:/New task|Edit|Delete/})).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
});
it('does not expose cached cards after losing access',()=>{
    mocks.resource.mockReturnValue({error:new ApiError(404,'Unavailable'),loading:false,reload:mocks.reload});show();
    expect(screen.queryByText('Volunteer dashboard')).toBeNull();expect(screen.getByRole('alert').textContent).toContain('current team members');
});
it('requires confirmation before deletion and keeps cancellation safe',async()=>{
    mocks.remove.mockResolvedValue(undefined);show();const user=userEvent.setup();
    await user.click(screen.getByRole('button',{name:'Delete Volunteer dashboard'}));
    expect(mocks.remove).not.toHaveBeenCalled();await user.click(screen.getByRole('button',{name:'Cancel'}));
    expect(mocks.remove).not.toHaveBeenCalled();await user.click(screen.getByRole('button',{name:'Delete Volunteer dashboard'}));
    await user.click(screen.getByRole('button',{name:'Delete task'}));
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('/tasks/task-a',expect.any(AbortSignal));
});
it('does not run a second task create while the first is pending',async()=>{
    let finish!:(value:unknown)=>void;mocks.post.mockReturnValue(new Promise(resolve=>{finish=resolve;}));show();const user=userEvent.setup();
    await user.click(screen.getByRole('button',{name:'New task'}));await user.type(screen.getByLabelText('Task title'),'Prepare the demo');
    await user.click(screen.getByRole('button',{name:'Create task'}));await user.click(screen.getByRole('button',{name:'Saving…'}));expect(mocks.post).toHaveBeenCalledOnce();await act(async()=>finish(task));
});
