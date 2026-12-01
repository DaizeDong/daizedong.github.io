---
title: "Sitemap"
permalink: /sitemap/
---

{% include base_path %}

All pages on this site. An [XML version]({{ base_path }}/sitemap.xml) is also available.

## Pages

{% assign pages = site.pages | where_exp: "p", "p.title" | sort: "title" %}
{% for p in pages %}{% unless p.url == "/404.html" or p.url == page.url %}
- [{{ p.title }}]({{ base_path }}{{ p.url }})
{%- endunless %}{% endfor %}

## Teaching

{% for t in site.teaching reversed %}
- [{{ t.title }}]({{ base_path }}{{ t.url }})
{%- endfor %}
