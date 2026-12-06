# Daize Dong's Homepage

Daize Dong's academic homepage features research on efficient neural networks, publications, and open-source Claude Code skills.

Read the [publications](https://daizedong.github.io/publications/) or browse the [Claude Code skills and tools](https://daizedong.github.io/projects/#claude-code-skills-and-tools). For a skill that compares checkout prices across stores, see [Shopping Aggregator](https://github.com/DaizeDong/shopping-aggregator).

English | [简体中文](README_CN.md)

## Editing Content

The [site](https://daizedong.github.io/) uses Jekyll. GitHub Pages publishes each push to `master`. Most content lives in data files.

| What | Where |
| --- | --- |
| Name, Chinese name, email, Google Scholar, GitHub | `author` block in `_config.yml` |
| Header lines, CV link, footer address | `_data/profile.yml` |
| Short bio and research interests | `_pages/about.md` |
| News | `_data/news.yml` |
| Publications (home shows entries with `selected: true`; `id` and `arxiv` enable Ask AI) | `_data/publications.yml` |
| Topic tag colors | `_data/pub_tags.yml` |
| Experience | `_data/experiences.yml` |
| Projects | `_data/projects.yml` |
| Honors and awards (hidden while empty) | `_data/honors.yml` |
| Service (hidden while empty) | `_data/service.yml` |
| Navigation and dropdowns | `_data/navigation.yml` |
| Course pages | `_teaching/` |
| CV and teaching files | `files/` |

To publish a new CV, add the PDF under `files/cv/` and point `cv_url` in `_data/profile.yml` at it.

## Paper Pages

Every entry in `_data/publications.yml` with an `id` and an `arxiv` field gets a page at `/papers/<id>/` with the abstract, links, citation count and BibTeX, and its title links there from the publication lists. After adding or editing a paper, run:

```sh
python scripts/update_papers.py
```

A paper gets a figure in the lists when `images/papers/<id>.webp` exists (640x400, white background; the overview figure from the arXiv source works well).

It fetches abstracts from arXiv and citation counts from Semantic Scholar into `_data/paper_meta.json`, builds BibTeX from the entry's venue, and writes the page stubs in `_papers/`. Rerun it now and then to refresh citation counts. Mark the home page selection with `selected: true`.

The same script refreshes GitHub star counts for `/projects/`, which renders `_data/projects.yml` as cards. Each item has a `repo` (owner/name, for the Code link, language and stars from `_data/repo_meta.json`), a one-line `tagline` saying what it does, a `desc`, a `kind` badge and an `icon` from `_includes/project-icon.html`. A group that lists `areas` gets filter buttons, and each item's `area` picks its filter and colour.

## Search and AI Discovery

`_includes/structured-data.html` adds schema.org data (a Person on the home page, a ScholarlyArticle per paper page, SoftwareSourceCode records on `/projects/`) and Google Scholar `citation_*` tags on paper pages. `robots.txt` points crawlers at `sitemap.xml`, and `llms.txt` is a plain-text summary of the profile, papers and projects for AI answer engines; all three are generated from the `_data/` files, so they stay current. Profiles listed under `same_as` in `_data/profile.yml` tell search engines which accounts are the same person.

## Blog

Posts live in `_posts/` as `YYYY-MM-DD-slug.md` and appear at `/blog/<year>/<slug>/`. The Blog menu item and page fill in automatically once the first post exists, and posts are included in `feed.xml`.

```yaml
---
title: "How Predictable Is MoE Routing?"
subtitle: "One line under the title."
authors: ["Daize Dong", "Jiang Liu"]
affiliation: "AMD"
tags: [Mixture-of-Experts]
math: true          # render $$...$$ math with KaTeX
---
```

Write math as `$$...$$` (inline or on its own lines). Use `<figure>` with an SVG and a `<figcaption>` for figures; add `{: .wide}` after a figure for full width. A contents list is built from the `##` and `###` headings when there are at least three, and every post ends with a BibTeX block (`citation: false` hides it, `toc: false` hides the contents list). Drafts go in `_drafts/` and only render with `jekyll serve --drafts`.

## Ask AI

Each paper has an Ask AI button that opens a chat about it, answered from the paper's full text by a Cloudflare Worker and a bridge on the owner's machine. See `worker/README.md` for how it works, its limits and how to deploy it.

## Layout and Styles

- `_layouts/default.html` is the page shell. Its inline script applies the saved or system color theme before first paint; keep it free of `//` comments because production HTML is minified onto one line.
- `_includes/site-header.html` renders the photo header, contact buttons, navigation, mobile drawer and theme toggle.
- `_layouts/home.html` builds the home page sections; `_layouts/single.html` wraps every other page.
- `assets/css/site.scss` holds all styles. Colors are tokens with a light and a dark set, chosen to meet WCAG 2.1 AA contrast.
- `assets/js/site.js` handles the theme toggle, mobile drawer, dropdown keyboard support and scroll reveal. Motion is disabled when the visitor prefers reduced motion.
- `_includes/paper-chat.html` and `assets/js/paper-chat.js` are the Ask AI dialog; it is included only on pages that list papers.

## Local Preview

```sh
bundle install
bundle exec jekyll serve -l -H localhost
```

Then open `http://localhost:4000`. Set `JEKYLL_ENV=production` to reproduce the minified production output.

## Credits

The site started from the [Academic Pages](https://github.com/academicpages/academicpages.github.io) template, itself derived from Michael Rose's [Minimal Mistakes](https://mmistakes.github.io/minimal-mistakes/) theme, and is released under the MIT License (see `LICENSE`). The header photo is from [Unsplash](https://unsplash.com/photos/KfdzSScZbtg) under the Unsplash License.
