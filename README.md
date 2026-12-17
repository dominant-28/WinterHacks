# Aaji's Kitchen

Turns a spoken family recipe (Marathi or Hindi) into a recipe a first-timer can follow.
Built for Winter Hacks (WeMakeDevs x AWS Builder Center).

## Run locally

Needs Node.js 22.12 or newer.

    npm run install:all
    npm run dev:server    # terminal 1, http://localhost:4000
    npm run dev:client    # terminal 2, http://localhost:5173

## Production

    npm run build
    npm start             # Express serves the API and the React build

## AI tools used

- Claude (Anthropic)
