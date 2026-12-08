# claude-games

Two terminal games that run as Claude Code mods, so you have something to play while Claude works. Each one shows above the prompt and tells you when Claude is done.

| Command | Game |
|---|---|
| `/snake` | Snake: arrows, WASD or hjkl to steer, Space to pause, R to restart |
| `/marbles` | Jungle marbles: aim with ←/→ or the mouse, Space or click to shoot, ↓ to swap colours, P to pause |

Click the board to give it the keys, and press Esc to hand them back to the prompt. Run the command again to hide the game. Your best score is kept between sessions.

## Install

This repo is private, so you need to be a collaborator and have git access to GitHub (`gh auth login` is enough).

```
/plugin marketplace add StefanJonssonInExchange/claude-games
/plugin install snake@local-mods
/plugin install jungle-marbles@local-mods
```

Restart Claude Code, then type `/snake` or `/marbles`.

## Develop

`claude plugin test ./snake` and `claude plugin test ./jungle-marbles` run each mod's tests.
