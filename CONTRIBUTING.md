# Contributing

## Development

Use Node.js 24 LTS, the same version used by CI and publishing.

Clone the repository from GitHub.

```
$ git clone https://github.com/github/relative-time-element
```

Now cd into the directory and install the development dependencies.

```
$ cd relative-time-element/
$ npm ci
$ npx playwright install chromium
```

## Testing

Run lint tools, build the package, and run the headless browser tests.

```
$ npm test
```

## Publishing

Include a [changeset](.changeset/README.md) with each releasable change. Review and merge the automated **Release tracking** pull request when ready to release. It updates `package.json`, `package-lock.json`, and `CHANGELOG.md`, but does not publish anything.

To publish the prepared version to npm, [create a GitHub release](https://github.com/github/relative-time-element/releases/new) from the merged commit, with a tag matching the version in `package.json` (for example, `v5.5.1`). If the tag does not exist yet, create it from the release page while creating the release.

Publishing the release automatically triggers the [Publish workflow](https://github.com/github/relative-time-element/actions/workflows/publish.yml), which tests the package and publishes the tagged version to npm.
