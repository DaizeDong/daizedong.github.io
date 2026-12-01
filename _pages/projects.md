---
title: "Projects"
permalink: /projects/
---

{% include base_path %}

More of my projects are on [GitHub](https://github.com/DaizeDong).

{% for g in site.data.projects %}
## {{ g.group }}

<ul class="projects">
{%- for p in g.items -%}
<li class="project reveal">
  <div class="project__title">{{ p.title }}</div>
  <div class="project__meta">{% if p.venue %}<span class="project__venue">{{ p.venue }}</span>{% endif %}<span class="links">
  {%- for l in p.links %}{% if l.url contains "://" %}{% assign u = l.url %}{% else %}{% assign u = l.url | prepend: base_path %}{% endif %}<a class="pub__link" href="{{ u }}">[{{ l.name }}<span class="sr-only">: {{ p.title }}</span>]</a>{% endfor %}</span></div>
  <p class="project__desc">{{ p.desc }}</p>
</li>
{%- endfor -%}
</ul>
{% endfor %}
