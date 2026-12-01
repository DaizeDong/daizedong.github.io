# Agent Guidelines

This repository is Daize Dong's personal homepage (Jekyll on GitHub Pages). It began as an Academic Pages fork but the theme layer has been replaced; do not reintroduce upstream template files or open pull requests against `academicpages/academicpages.github.io`.

- Read `README.md` first: it maps every piece of content to its data file.
- Edit content in `_data/*.yml`, `_pages/` and `_teaching/`; edit presentation only in `_layouts/`, `_includes/site-*.html`, `_includes/*-list.html`, `assets/css/site.scss` and `assets/js/site.js`.
- Keep every text color pair at WCAG 2.1 AA in both the light and the dark theme, keep keyboard focus visible, and respect `prefers-reduced-motion`.
- Inline scripts must not contain `//` comments; production HTML is minified onto one line.
- Never change facts (paper titles, author lists, venues, dates) unless the owner supplies them.
- `worker/` is the Ask AI backend (Cloudflare Worker plus a bridge on the owner's machine); read `worker/README.md` before touching it. Visitor text must only ever reach a model through llmcall `mode="text"`.
- Preview with `bundle exec jekyll serve`; check both themes and a phone-width viewport before pushing.
