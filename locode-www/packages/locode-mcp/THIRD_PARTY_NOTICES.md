# Third-party notices

The bundled executable contains open-source dependencies, including the
Model Context Protocol TypeScript SDK and its runtime dependencies. Their
respective licenses remain applicable.

The build writes extracted license comments to `dist/cli.cjs.LEGAL.txt`.
Inspect that file together with this notice as part of each release review.

The PDF parser is installed as the external runtime dependency `pdf-parse`.
Its PDF.js and native canvas dependencies retain their package paths and ship
their own license notices. Review those installed package licenses together
with the bundled executable notices; they are not included in the CLI license
comment file merely by declaring an external dependency.
