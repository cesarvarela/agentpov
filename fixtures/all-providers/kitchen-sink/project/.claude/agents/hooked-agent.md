---
name: hooked-agent
description: Fixture subagent with frontmatter hooks.
hooks:
  Stop:
    - hooks:
        - type: command
          command: echo Agent:Stop >> "$CLAUDE_PROJECT_DIR/.hooks.log"
---
Fixture.
