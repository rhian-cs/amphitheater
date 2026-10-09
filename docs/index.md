# Amphitheater

A very small, self-hosted screen sharing app: one person shares their
screen (and its audio) to a room, everyone with the link watches.

::: info
These docs are under construction — pages are landing as they are
written.
:::

```mermaid
flowchart LR
    S["Sharer<br/>screen + audio"] --> SRV["Server<br/>fan-out"]
    SRV --> V1["Viewer"]
    SRV --> V2["Viewer"]
```
