---
name: hooked
description: Fixture skill that declares its own hooks.
hooks:
  PostToolUse:
    - matcher: Edit|Write
      hooks:
        - type: command
          command: echo Skill:PostToolUse >> "$CLAUDE_PROJECT_DIR/.hooks.log"
---
Fixture.
