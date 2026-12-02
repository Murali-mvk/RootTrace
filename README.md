# RootTrace

RootTrace is a local-first developer workspace for tracing application issues from reported symptoms through evidence to a root cause and verified solution.

## Run locally

```sh
npm install
npm run dev
```

The app entry point, source code, styles, and static assets are in `frontend/`.

## Available checks

```sh
npm run build
npm run lint
```

## Workspace features

- Overview charts, recent investigations, and an activity timeline.
- Responsive Bento quick actions for adding evidence, starting investigations, and revisiting causes and saved solutions.
- Single-prompt investigation composer with multi-file image, log, code, and configuration attachments.
- Editable investigations with searchable status filters and local persistence.
- Evidence library for code, logs, configuration, terminal output, and uploaded screenshots.
- Draggable React Flow cause-and-effect explorer.
- Solution workspace with editable verification checklists and copyable examples.
- Light and dark claymorphism themes.
- JSON workspace report export.
- Prototype-only sign-up and sign-in flow using in-memory credentials for the current page session.

Investigation data and theme preferences are stored in the browser's local storage. Sign-up credentials are kept in application memory only and are cleared on refresh; this is a clickable prototype, not secure authentication. Do not use real passwords or sensitive data. Connect a backend authentication provider before production use. The root-cause suggestions and sample metrics are demo content; analysis is simulated and is not connected to an AI service or a production system.
