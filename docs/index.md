---
layout: home

hero:
  name: Amphitheater
  text: Self-hosted screen sharing for your friends
  tagline: Share your screen — and its sound — or your webcam, to a room. Everyone with the link watches in their browser.
  image:
    src: /logo.png
    alt: Amphitheater logo
  actions:
    - theme: brand
      text: Get started
      link: /what-is-amphitheater

features:
  - icon: 🖥️
    title: The screen, with its sound
    details: >
      What viewers hear is what the screen is playing. Amphitheater
      captures screen audio, and a webcam when you want one — video
      only: a microphone is never recorded, never sent, anywhere in
      the app.
  - icon: 🔗
    title: Watching is just a link
    details: >
      Viewers open the room link in a browser. No account, no install,
      no browser extension.
  - icon: 🎭
    title: Built for watch parties
    details: >
      Several people can share at once and every tile has its own volume, fullscreen, and
      picture-in-picture.
  - icon: 📦
    title: One small server
    details: >
      A single Docker image. SQLite on a volume, no external database,
      no message broker, no third-party accounts — yours stays yours.
  - icon: 🔐
    title: Your door, your keys
    details: >
      The first login creates the administrator; every later account
      is created by an admin. Anyone with a room link joins as a guest.
  - icon: 🧹
    title: Rooms are ephemeral
    details: >
      A room exists while people are in it; a while after the last one
      leaves, it's cleaned up entirely. Nothing is stored, nothing
      plays back later — and even a server restart can't kill the
      link: everyone reconnects on their own.
---
