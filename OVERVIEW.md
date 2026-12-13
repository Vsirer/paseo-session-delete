Session Delete adds permanent session deletion directly inside the Paseo desktop and mobile apps.

It provides a composer pill button above each open agent to permanently delete the current session with confirmation, a sidebar item that opens a session management screen for filtering active and archived sessions or purging all archived sessions at once, and a Command Center entry for the active agent.

Requires Paseo 0.18.0 or later. No background timers, subscriptions, or lifecycle hooks are used; requests run only when you open the screen or trigger a deletion.

When the option to clean underlying CLI session files is enabled, deleting a session also removes matching local session files for Claude Code, Codex, or Antigravity (via the local `agy` CLI) on the daemon host.
