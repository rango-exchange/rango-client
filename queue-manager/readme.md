# Queue Manager

The `queue-manager` package is a JavaScript library for enqueuing tasks and running them based on their conditions. It manages a state machine for each queue and stores data in the browser's IndexedDB.

# Packages

## Core

The `core` package is the backbone of queue-manager. It provides a state machine to manage the queue of tasks and the conditions under which they should be executed. It also stores data in the browser's IndexedDB so that it can be retrieved later.

The Rango SDK (`@rango-dev/sdk`) builds its swap execution on top of it.

# Installation

```
yarn add @rango-dev/queue-manager-core

# or using NPM

npm install @rango-dev/queue-manager-core
```

# Contributing

Contributions to queue-manager are welcome! To get started, fork the repository and create a new branch for your changes. Then, submit a pull request with your changes.
