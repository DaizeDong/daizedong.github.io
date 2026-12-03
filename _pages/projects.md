---
title: "Projects"
permalink: /projects/
wide: true
description: "Open-source projects by Daize Dong: Claude Code skills, plugins and tools for reliable AI agents, research tools and course notes."
---

{% include base_path %}

Open-source skills, tools and notes. Research code lives with each [paper]({{ base_path }}/publications/); everything else is on [GitHub](https://github.com/DaizeDong).

{% for g in site.data.projects %}
{%- assign gid = g.group | slugify %}
## {{ g.group }}
{: #{{ gid }}}

{% if g.intro %}<p class="cards__intro">{{ g.intro }}</p>{% endif %}
{%- if g.areas %}
<div class="filters" role="group" aria-label="Filter {{ g.group }}" data-filter-for="{{ gid }}-cards" hidden>
  <button type="button" class="filter" aria-pressed="true" data-area="all">All <span class="filter__n">{{ g.items.size }}</span></button>
  {%- for ar in g.areas %}
  {%- assign n = g.items | where: "area", ar.key | size %}
  <button type="button" class="filter filter--{{ ar.color }}" aria-pressed="false" data-area="{{ ar.key }}">{{ ar.label }} <span class="filter__n">{{ n }}</span></button>
  {%- endfor %}
</div>
{%- endif %}
<ul class="cards" id="{{ gid }}-cards">
{%- for p in g.items -%}
{%- assign r = site.data.repo_meta[p.repo] -%}
{%- assign color = g.color | default: "teal" -%}
{%- assign area_label = "" -%}
{%- if g.areas -%}{%- assign ar = g.areas | where: "key", p.area | first -%}{%- assign color = ar.color -%}{%- assign area_label = ar.label -%}{%- endif -%}
<li class="card card--{{ color }}"{% if p.area %} data-area="{{ p.area }}"{% endif %}>
  <div class="card__top">
    <span class="card__icon">{% include project-icon.html name=p.icon %}</span>
    <span class="card__kind">{{ p.kind }}</span>
  </div>
  <h3 class="card__title"><a class="card__link" href="https://github.com/{{ p.repo }}">{{ p.title }}</a></h3>
  <p class="card__tagline">{{ p.tagline }}</p>
  <p class="card__desc">{{ p.desc }}</p>
  <div class="card__foot">
    {%- if r.language %}<span class="card__lang"><span class="card__dot" aria-hidden="true"></span>{{ r.language }}</span>{% endif -%}
    {%- if r.stars > 0 %}<span class="card__stars" aria-label="{{ r.stars }} GitHub stars">&#9733; {{ r.stars }}</span>{% endif -%}
    {%- if area_label != "" %}<span class="card__area">{{ area_label }}</span>{% endif -%}
    <span class="card__links">
      {%- for l in p.links %}{% if l.url contains "://" %}{% assign u = l.url %}{% else %}{% assign u = l.url | prepend: base_path %}{% endif %}<a class="card__btn" href="{{ u }}">{{ l.name }}<span class="sr-only">: {{ p.title }}</span></a>{% endfor -%}
      <a class="card__btn card__btn--code" href="https://github.com/{{ p.repo }}">{% include icon.html name="github" %}<span>Code</span><span class="sr-only">: {{ p.title }}</span></a>
    </span>
  </div>
</li>
{%- endfor -%}
</ul>
{% endfor %}

<script src="{{ base_path }}/assets/js/projects.js" defer></script>
