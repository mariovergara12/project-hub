// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Notifications } from '../src/Notifications';
import { NotificationBell } from '../src/NotificationBell';
import type { NotificationPage } from '../src/types';

const mocks=vi.hoisted(()=>({user:'member',get:vi.fn(),patch:vi.fn(),post:vi.fn()}));
vi.mock('../src/auth-context',()=>({useAuth:()=>({session:{user:{id:mocks.user}}})}));
vi.mock('../src/api',()=>({api:{get:mocks.get,patch:mocks.patch,post:mocks.post}}));
const page:NotificationPage={items:[{id:'notice-a',kind:'task_assigned',title:'You have a new task',message:'Volunteer dashboard was assigned to you in Campus garden.',link:'/projects/project-a/tasks',created_at:'2026-11-30T10:00:00Z',read_at:null}],next_cursor:null,unread_count:1};
function show(){return render(<MemoryRouter initialEntries={['/notifications']}><Routes><Route path="/notifications" element={<Notifications/>}/><Route path="/projects/project-a/tasks" element={<h1>Task manager route</h1>}/></Routes></MemoryRouter>);}
beforeEach(()=>{vi.resetAllMocks();mocks.user='member';mocks.get.mockResolvedValue(page);mocks.patch.mockResolvedValue({read:true});mocks.post.mockResolvedValue({read:true});});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();});
it('updates the badge while the page is visible and pauses background polling',async()=>{
    vi.useFakeTimers();const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
    await act(async()=>{render(<MemoryRouter><NotificationBell/></MemoryRouter>);});
    expect(screen.getByRole('link',{name:'Notifications, 1 unread'})).toBeTruthy();
    mocks.get.mockResolvedValue({...page,unread_count:2});
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
    expect(screen.getByRole('link',{name:'Notifications, 2 unread'})).toBeTruthy();
    visibility.mockReturnValue('hidden');const calls=mocks.get.mock.calls.length;
    await act(async()=>{await vi.advanceTimersByTimeAsync(15000);});
    expect(mocks.get).toHaveBeenCalledTimes(calls);
});
it('shows the unread badge and links to notifications',async()=>{
    render(<MemoryRouter><NotificationBell/></MemoryRouter>);
    expect(await screen.findByRole('link',{name:'Notifications, 1 unread'})).toBeTruthy();
});
it('opens an assignment only after its read status is saved',async()=>{
    show();const user=userEvent.setup();await user.click(await screen.findByRole('link',{name:'Open task manager'}));
    expect(mocks.patch).toHaveBeenCalledExactlyOnceWith('/notifications/notice-a/read',{},expect.any(AbortSignal));
    expect(await screen.findByRole('heading',{name:'Task manager route'})).toBeTruthy();
});
it('marks all notices as read and refreshes the inbox',async()=>{
    show();const user=userEvent.setup();await screen.findByText('You have a new task');
    await user.click(screen.getByRole('button',{name:'Mark all as read'}));
    expect(mocks.post).toHaveBeenCalledExactlyOnceWith('/me/notifications/read',{},expect.any(AbortSignal));
    await waitFor(()=>expect(mocks.get).toHaveBeenCalledTimes(2));
});
it('does not offer an inaccessible or deleted task link',async()=>{
    mocks.get.mockResolvedValue({...page,items:[{...page.items[0],link:null}]});show();
    await screen.findByText('You have a new task');expect(screen.queryByRole('link',{name:'Open task manager'})).toBeNull();
});
it('keeps errors retryable without inventing an empty inbox',async()=>{
    mocks.get.mockRejectedValueOnce(new Error('Connection unavailable')).mockResolvedValue(page);show();
    await screen.findByRole('alert');expect(screen.queryByText('You’re all caught up')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button',{name:'Retry notifications'}));
    expect(await screen.findByText('You have a new task')).toBeTruthy();
});
it('clears the previous account content immediately on account change',async()=>{
    const view=show();await screen.findByText('You have a new task');
    mocks.get.mockReturnValue(new Promise(()=>{}));mocks.user='other-account';
    view.rerender(<MemoryRouter><Notifications/></MemoryRouter>);
    expect(screen.queryByText('You have a new task')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Loading');
});
it('refreshes on focus and cancels pending requests on exit',async()=>{
    const view=show();await screen.findByText('You have a new task');
    mocks.get.mockReturnValue(new Promise(()=>{}));await act(async()=>window.dispatchEvent(new Event('focus')));
    const signal=mocks.get.mock.calls.at(-1)![1];view.unmount();expect(signal.aborted).toBe(true);
});
