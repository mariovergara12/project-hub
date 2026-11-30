// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileSelections } from '../src/ProfileSelections';
import type { Me } from '../src/types';

const mocks = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn(), resource: vi.fn(), reload: vi.fn() }));
vi.mock('../src/api', () => ({ api: { put: mocks.put, post: mocks.post }, loadCatalog: vi.fn() }));
vi.mock('../src/use-resource', () => ({ useResource: mocks.resource }));
const skills = [{ id: 'python-id', name: 'python' }, { id: 'react-id', name: 'react' }];
const interests = [{ id: 'robotics-id', name: 'robotics' }];
const me: Me = { id: 'user-a', role: 'student', faculty_verified_at: null, profile: null,
    skills: [skills[0]], interests: [] };
beforeEach(() => {
    vi.resetAllMocks();
    mocks.resource.mockImplementation(path => ({
        data: { items: path === '/skills' ? skills : interests, next_cursor: null },
        loading: false, reload: mocks.reload,
    }));
});
afterEach(cleanup);
it('loads the saved profile selections as checked boxes', () => {
    render(<ProfileSelections me={me} />);
    expect((screen.getByRole('checkbox', { name: 'python' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'react' }) as HTMLInputElement).checked).toBe(false);
});
it('replaces skills using IDs and displays the confirmed server selection', async () => {
    mocks.put.mockResolvedValue({ skills: [skills[1]] });
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'python' }));
    await user.click(screen.getByRole('checkbox', { name: 'react' }));
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith('/me/skills', { skill_ids: ['react-id'] });
    expect(screen.getByText('Skills saved.')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'react' }) as HTMLInputElement).checked).toBe(true);
});
it('clears a selection by saving an empty array', async () => {
    mocks.put.mockResolvedValue({ skills: [] });
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'python' }));
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith('/me/skills', { skill_ids: [] });
});
it('creates a custom skill, saves its ID, and removes it without deleting the catalog entry', async () => {
    const custom = { id: 'cpp-id', name: 'c++' };
    mocks.post.mockResolvedValue(custom);
    mocks.put.mockResolvedValueOnce({ skills: [...me.skills, custom] }).mockResolvedValueOnce({ skills: me.skills });
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: 'Search or add a skill' }), 'C++');
    await user.click(screen.getByRole('button', { name: 'Add “C++”' }));
    expect(mocks.post).toHaveBeenCalledWith('/skills', { name: 'c++' }, expect.any(AbortSignal));
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    expect(mocks.put).toHaveBeenLastCalledWith('/me/skills', { skill_ids: ['python-id', 'cpp-id'] });
    await user.click(screen.getByRole('button', { name: 'Remove c++' }));
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    expect(mocks.put).toHaveBeenLastCalledWith('/me/skills', { skill_ids: ['python-id'] });
    expect((screen.getByRole('checkbox', { name: 'c++' }) as HTMLInputElement).checked).toBe(false);
});
it('finds an existing skill without offering to create a duplicate and retains a failed custom name', async () => {
    mocks.post.mockRejectedValue(new Error('Could not reach the service.'));
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    const search = screen.getByRole('searchbox', { name: 'Search or add a skill' });
    await user.type(search, ' REACT ');
    expect(screen.queryByRole('button', { name: /Add “/ })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'react' })).toBeTruthy();
    await user.clear(search);
    await user.type(search, 'C++');
    await user.click(screen.getByRole('button', { name: 'Add “C++”' }));
    expect(screen.getByRole('alert').textContent).toContain('Could not reach');
    expect((search as HTMLInputElement).value).toBe('C++');
    expect(screen.getByRole('button', { name: 'Remove python' })).toBeTruthy();
});
it('saves interests separately without resetting unsaved skill choices', async () => {
    mocks.put.mockResolvedValue({ interests });
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'react' }));
    await user.click(screen.getByRole('checkbox', { name: 'robotics' }));
    await user.click(screen.getByRole('button', { name: 'Save interests' }));
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith('/me/interests', { interest_ids: ['robotics-id'] });
    expect((screen.getByRole('checkbox', { name: 'react' }) as HTMLInputElement).checked).toBe(true);
});
it('retains choices and shows failed saves without reporting success', async () => {
    mocks.put.mockRejectedValue(new Error('Unknown skill IDs'));
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'react' }));
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    expect(screen.getByRole('alert').textContent).toContain('Unknown skill IDs');
    expect((screen.getByRole('checkbox', { name: 'react' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByText('Skills saved.')).toBeNull();
});
it('disables saving if the catalogs fail to load and offers retry', async () => {
    mocks.resource.mockReturnValue({ error: new Error('Unavailable'), loading: false, reload: mocks.reload });
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    const save = screen.getByRole('button', { name: 'Save skills' });
    expect(save.closest('fieldset')?.disabled).toBe(true);
    await user.click(save);
    expect(mocks.put).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Retry skills' }));
    expect(mocks.reload).toHaveBeenCalledTimes(1);
});
it('prevents repeated clicks during a selection save', async () => {
    let finish!: (value: unknown) => void;
    mocks.put.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<ProfileSelections me={me} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save skills' }));
    const pending = screen.getByRole('button', { name: 'Saving skills…' });
    expect(pending.closest('fieldset')?.disabled).toBe(true);
    await user.click(pending);
    expect(mocks.put).toHaveBeenCalledTimes(1);
    finish({ skills });
    await waitFor(() => expect(screen.getByText('Skills saved.')).toBeTruthy());
});
