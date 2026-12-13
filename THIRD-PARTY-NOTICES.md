# Third-party notices

Digicam Lab ships one library and two fonts. Everything else is original code
by AI Pulse under the MIT licence (see `LICENSE`).

## Library

| Package | Used for | Licence |
| --- | --- | --- |
| [fflate](https://github.com/101arrowz/fflate) 0.8 | Building the batch ZIP file | MIT, Copyright (c) 2026 Arjun Barrett (full text below) |

## Fonts

Each font is licensed under the [SIL Open Font License 1.1](https://openfontlicense.org).
Its full licence text sits next to the font file in `src/assets/fonts/<font>/OFL.txt`.
The fonts are bundled with the app and loaded from its own files: there are no
requests to any web font service.

| Font | Used for | Author / copyright | Licence | Source |
| --- | --- | --- | --- | --- |
| DSEG7 Classic Bold | Seven-segment date stamp | Copyright (c) 2017 keshikan, Reserved Font Name "DSEG" | OFL 1.1 | npm package `dseg` 0.46.0 |
| VT323 | Interface text and the pixel date stamp style | Copyright 2011 The VT323 Project Authors | OFL 1.1 | npm package `@fontsource/vt323` 5.3.1 (Latin subset) |

The font files are unmodified. Only the weights and subsets listed above are included.

## Development tools

These are used to build and test the app. None of their code ships in the app.

- [Vite](https://vitejs.dev) (MIT)
- [TypeScript](https://www.typescriptlang.org) (Apache-2.0)
- [Vitest](https://vitest.dev) (MIT)
- [Playwright](https://playwright.dev) (Apache-2.0)
- [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) (MIT)

## fflate licence

```
MIT License

Copyright (c) 2026 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
