---
title: "Projects"
permalink: /projects/
description: "Open-source projects by Daize Dong: Mixture-of-Experts models, tools for building reliable AI agents, Claude Code agent skills, research tools and course notes."
---

{% include base_path %}

Open-source work on Mixture-of-Experts (MoE), agent skills and research tooling. Everything is on [GitHub](https://github.com/DaizeDong).

<nav class="jump" aria-label="Project Groups">{% for g in site.data.projects %}<a href="#{{ g.group | slugify }}">{{ g.group }}</a>{% endfor %}</nav>

{% for g in site.data.projects %}
## {{ g.group }}
{: #{{ g.group | slugify }}}

<ul class="projects">
{%- for p in g.items -%}
{%- assign r = site.data.repo_meta[p.repo] -%}
<li class="project reveal">
  <div class="project__title">{% if p.repo %}<a href="https://github.com/{{ p.repo }}">{{ p.title }}</a>{% else %}{{ p.title }}{% endif %}</div>
  <div class="project__meta">
    {%- if p.venue %}<span class="project__venue">{{ p.venue }}</span>{% endif -%}
    {%- if r %}<span class="project__stat">{% if r.language %}<span class="project__lang">{{ r.language }}</span>{% endif %}{% if r.stars > 0 %}<span class="project__stars" aria-label="{{ r.stars }} GitHub stars">&#9733; {{ r.stars }}</span>{% endif %}</span>{% endif -%}
    <span class="links">
    {%- if p.repo %}<a class="pub__link" href="https://github.com/{{ p.repo }}">[Code<span class="sr-only">: {{ p.title }}</span>]</a>{% endif -%}
    {%- for l in p.links %}{% if l.url contains "://" %}{% assign u = l.url %}{% else %}{% assign u = l.url | prepend: base_path %}{% endif %}<a class="pub__link" href="{{ u }}">[{{ l.name }}<span class="sr-only">: {{ p.title }}</span>]</a>{% endfor %}</span>
  </div>
  <p class="project__desc">{{ p.desc }}</p>
</li>
{%- endfor -%}
</ul>
{% endfor %}
