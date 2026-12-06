# Daize Dong 的学术主页

这里收录了 Daize Dong 关于高效神经网络的研究、发表的论文，以及他开发的 Claude Code 开源技能。

可以查看[论文列表](https://daizedong.github.io/publications/)，也可以浏览 [Claude Code 技能和工具](https://daizedong.github.io/projects/#claude-code-skills-and-tools)。想比较同一商品在不同商店的到手价，可以直接查看[比价技能 Shopping Aggregator](https://github.com/DaizeDong/shopping-aggregator)。

[English](README.md) | 简体中文

## 维护与预览

[主页](https://daizedong.github.io/)使用 Jekyll 构建，推送到 `master` 后由 GitHub Pages 自动发布。论文在 `_data/publications.yml` 中维护，项目在 `_data/projects.yml` 中维护。其余内容的文件位置见[英文维护说明](README.md#editing-content)。

在仓库根目录运行以下命令，然后打开 `http://localhost:4000` 预览。

```sh
bundle install
bundle exec jekyll serve -l -H localhost
```
