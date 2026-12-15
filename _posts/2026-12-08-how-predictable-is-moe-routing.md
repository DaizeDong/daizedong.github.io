---
title: "How Predictable Is Expert Routing in MoE Models?"
date: 2026-12-08 15:00:00 -0500
permalink: /posts/2026/12/moe-routing-predictability/
math: true
description: "About 90% of next-token expert activation in MoE models is predictable from the past, falling to about 18% at 64 steps ahead. What it means for expert caching."
excerpt: "About 90% of next-token expert activation in Mixture-of-Experts (MoE) models is predictable from the past, falling to about 18% at 64 steps ahead, and a trained predictor recovers about half of the next-token part. We measure the ceiling on eighteen MoE models from ten labs, train predictors on five of them, and test what prediction buys for expert caching and batching."
authors:
  - Daize Dong
  - Ximeng Sun
  - Shwai He
  - Huanwei Di
  - Ang Li
  - Hongyi Wang
  - Jiang Liu
byline: "Daize Dong<sup>1,2</sup>, Ximeng Sun<sup>1</sup>, Shwai He<sup>3</sup>, Huanwei Di<sup>2</sup>, Ang Li<sup>3</sup>, Hongyi Wang<sup>2</sup>, Jiang Liu<sup>1</sup>"
affiliation: "<sup>1</sup>AMD &nbsp; <sup>2</sup>Rutgers University &nbsp; <sup>3</sup>University of Maryland"
header:
  image: moe-routing-predictability-card.png
tags:
  - Mixture-of-Experts
  - MoE Inference
  - Expert Offloading
  - Expert Caching
  - Routing Prediction
seo_head: "seo-pages/how-predictable-is-moe-routing.html"
---

*arXiv: [2612.13265](https://arxiv.org/abs/2612.13265). Code and results: [GitHub](https://github.com/DaizeDong/moe-routing-predictability). Trained predictors: [Hugging Face](https://huggingface.co/DaizeDong/moe-routing-predictors). Prompts: [Hugging Face](https://huggingface.co/datasets/DaizeDong/moe-routing-predictor-prompts). Technical report: [PDF](/posts/2026/12/moe-routing-predictability/moe-routing-predictability.pdf).*

![Forking Setup and Routing Predictability Across Leads](/images/moe-routing/fig_hero.svg)

**Figure 1.** Panel (a) draws one decoding path forked at step $$t$$ into sampled branches, with the experts each branch selects in one layer at steps $$t+1$$ and $$t+64$$. Panel (b) plots two quantities against steps ahead $$N$$ on a log scale: above, the share of routing variance fixed by the past for sixteen chat models, and below, how many times more often than chance a selected expert returns for eleven models whose decoding path was saved. Selected experts, branches and the ceiling median are violet, the return-lift median is teal, single models are gray, and the dotted line marks chance.

<div class="abstract" markdown="1">

**Abstract**

Mixture-of-Experts (MoE) models have pushed the frontier of open language models by scaling parameters without scaling per-token compute. Many parts of an MoE system need to know which experts a token will use before the router selects them, from loading experts held in slower memory to balancing expert load and speculating on future tokens. This raises a basic question: *how much of a model's future computation is already decided by its past?* We formalize this question in a unified framework that extends routing prediction from the current token to future decoding steps, and we measure how much each signal, within and across layers and steps, contributes to predicting future routing. Across eighteen MoE models, we find that (1) about 90% of expert activation is predictable for the next token, while after 64 steps it drops to only about 17%; (2) a trained predictor can recover about half of this predictability for the next step, and the remainder depends on tokens not yet sampled; and (3) prediction pays off on the edge and when planned over windows of tokens, saving 12% to 14% of modeled decode time when caching experts for a single user over a slow link.

</div>

<div class="web-only" markdown="1">

[arXiv 2612.13265](https://arxiv.org/abs/2612.13265) · [Code, Results, and Trained Predictors](https://github.com/DaizeDong/moe-routing-predictability)

</div>

## 1. Introduction

Frontier open-weight models such as DeepSeek-V4, Kimi K3, Qwen3.8, GLM-5, and Inkling [1, 2, 3, 4, 5] activate only about 3% to 6% of their parameters per token through Mixture-of-Experts (MoE) routing [6]. Several parts of an MoE system need to know which experts belong to that active subset before the router selects them. Offloading engines and on-device systems store most experts in slower memory and prefetch them to overlap transfers with computation [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]. Expert-parallel serving places replicas and balances load from expected routing [19, 20], speculative decoding drafts future tokens whose experts the verifier will need [21, 22], and Reinforcement Learning (RL) training replays or rebalances routes across rollouts [23, 24].

How far ahead routing is predictable remains unmeasured. Most existing expert predictors target the current token and look at most a few layers ahead, because once that token is known, its experts are already fixed [25, 26, 27, 28]. Systems that plan further ahead from a request's activation traces do not measure how much of the future route is predictable [9]. Looking further ahead means predicting experts for tokens not yet generated, where part of the route remains open until future tokens are sampled. Prior studies show that consecutive tokens reuse experts [29, 30] and that future experts can be speculated from internal states [31]. Those correlations do not reveal how much of the future route the past determines, leaving no way to distinguish a weak predictor from a route the past leaves open. We therefore ask *how much of a model's future computation is already decided by its past*.

We separate predictor weakness from future sampling by decomposing routing variance across forked branches. A single *decoding path* shows only one of the futures a state could have produced, mixing a predictor's error with the randomness of sampling. By forking a decoding state into eight sampled *branches* that share their history and differ only in what they sample, we split routing variance into the part the past fixes and the part future sampling decides. The share fixed by the past is the *ceiling*, and the fraction of the ceiling a concrete predictor reaches is its *captured share* $$\kappa$$. The part of the ceiling a predictor misses is its *remainder*. On eighteen MoE models, we measure the ceiling and the captured share of a ridge regression over past signals. We also evaluate trained predictors and caching on five fully analyzed checkpoints. On those five and six further models, we attribute the predictable part to signals by layer and by step. We save the decoding paths of the eleven chat models outside those five, and we compare nineteen checkpoints of six families that have released training stages.

We report three findings.

- **Most Next-Token Routing Is Fixed by the Past.** For the next token, the past fixes a median of about 90% of routing variance across the sixteen chat models, falling to about 18% at 64 steps ahead (Figure 1). On the eleven models whose decoding path was saved, the same experts keep returning long after the exact picks are lost. Across the nineteen checkpoints of six families that have released training stages (Table 3), post-trained checkpoints keep routing information longer than their base models.
- **Trained Predictors Recover About Half of the Predictability.** On the five fully analyzed checkpoints, a trained predictor recovers about half of the next-token predictability and names about 70% of the selected experts one step ahead, where a perfect predictor would name about 95%. No larger predictor we tried closed the remainder, which depends on tokens not yet sampled.
- **Prediction Pays Off on the Edge and over Windows of Tokens.** For a single user caching experts over a slow link, predicted routes save 12% to 14% of modeled decode time over evicting the least recently or least frequently used expert. Batching gains little, because grouping requests by predicted routes barely improves load balance across GPUs.

## 2. Method

We decode with sampling, as chat models are served, making future expert routing random beyond the current step. One decoding step produces one token, and at step $$t$$ each MoE layer $$\ell$$ selects $$k$$ of its $$E$$ experts. We write $$y_{t+N} \in \{0,1\}^{L \times E}$$ for the binary selection vector across all $$L$$ layers $$N$$ steps ahead, call $$N$$ the *lead*, and write $$\mathcal{F}_t$$ for the prompt, the tokens so far, and every hidden state and router output up to step $$t$$. At $$N = 0$$, the current token fixes the route, and prediction only means reading a later layer's experts before that layer runs. For $$N \geq 1$$, intermediate sampled tokens also shape the route.

### 2.1 Ceiling and Captured Share

Total routing variance splits into a part fixed by the past and a part created by future sampling. Under squared error, the best possible prediction is the conditional mean $$q = \mathbb{E}[y_{t+N} \mid \mathcal{F}_t]$$, the probability that each expert is selected given the past, averaged over future sampling. With $$\operatorname{Var}(v) = \mathbb{E}\,\|v - \mathbb{E}v\|^2$$ summed over all layers and experts and evaluated over decoding states and sampling, routing variance decomposes as

$$
\operatorname{Var}(y_{t+N}) = \underbrace{\operatorname{Var}(q)}_{\sigma_b^2:\ \text{fixed by the past}} + \underbrace{\mathbb{E}\,\|y_{t+N} - q\|^2}_{\sigma_w^2:\ \text{decided by future sampling}} \tag{1}
$$

In principle, a predictor can explain the first term, which captures the variation in expected expert usage across decoding states. No predictor can account for $$\sigma_w^2$$, the spread created by future sampling from the same state. The ceiling is the share of routing variance fixed by the past,

$$
\rho(N) = \frac{\sigma_b^2}{\sigma_b^2 + \sigma_w^2}, \tag{2}
$$

and no predictor given only $$\mathcal{F}_t$$ can explain more. This makes $$\rho$$ the intraclass correlation of expert selection among the branches of a fork (Section 2.2). At $$N = 0$$, the ceiling equals one.

We evaluate a predictor $$\hat q$$ against this ceiling using both explained variance and expert hits. Its captured share is the fraction of the ceiling it reaches,

$$
\kappa(\hat q) = 1 - \frac{\mathbb{E}\,\|q - \hat q\|^2}{\sigma_b^2}, \qquad R^2(\hat q) = \rho \cdot \kappa(\hat q), \tag{3}
$$

where $$R^2$$ is the share of routing variance explained by the predictor, and $$1 - \kappa$$ is the remainder. To express these shares in terms of hits, we also report *top-$$k$$ recall*, or recall for short, defined as the fraction of the router's $$k$$ experts that appear among the predictor's $$k$$ highest-scoring experts, averaged over layers and steps.

### 2.2 Estimating the Ceiling by Forking

Forking a decoding state into multiple sampled branches directly separates sampling noise from past-driven variation. We decode a prompt to a *fork point* at step $$t$$ and sample $$K = 8$$ branches from that state (Figure 2). Because the branches share a history, their disagreement comes from sampling alone, whereas branch means vary across fork points with the past. Treating $$J$$ fork points as a one-way random-effects design with branch selections $$y_{j1}, \dots, y_{jK}$$, branch mean $$\bar y_j$$, and grand mean $$\bar y$$ gives

$$
\hat\sigma_w^2 = \frac{1}{J}\sum_j \frac{1}{K-1}\sum_{b}\|y_{jb} - \bar y_j\|^2, \qquad
\hat\sigma_b^2 = \frac{1}{J-1}\sum_j \|\bar y_j - \bar y\|^2 - \frac{\hat\sigma_w^2}{K}, \qquad
\hat\rho = \frac{\hat\sigma_b^2}{\hat\sigma_b^2 + \hat\sigma_w^2}. \tag{4}
$$

The $$-\hat\sigma_w^2/K$$ term removes the sampling noise that eight branches leave in each branch mean. Without this correction, sampling noise would inflate the ceiling most at long leads. We estimate $$\kappa$$ on the forks of held-out test prompts (Section 3). A predictor's squared error against the realized branches contains the irreducible noise $$\sigma_w^2$$, so we compare each prediction $$\hat q_j$$ with the branch mean $$\bar y_j$$ of its fork, whose sampling error is independent of $$\hat q_j$$ and adds $$\sigma_w^2/K$$:

$$
\hat\kappa = 1 - \frac{\frac{1}{J}\sum_j \|\hat q_j - \bar y_j\|^2 - \hat\sigma_w^2/K}{\hat\sigma_b^2}. \tag{5}
$$

![Forking a Decoding State](/images/moe-routing/fig_fork.svg)

**Figure 2.** The diagram draws one shared history up to step $$t$$ and eight branches sampled from it, each followed past step $$t+N$$. Spread within a fork measures sampling noise, and spread across fork means, corrected for that noise, sets the ceiling $$\rho$$. The sampled branches are violet, and the dashed line marks step $$t+N$$.

### 2.3 Predictors

Following ExpertFlow [27] and Read-ME [26], we test how much of the ceiling is recoverable by training all-layer predictors that read the state at step $$t$$ and score every expert of every layer in one pass, shifting the target from the current token to step $$t+N$$. Their inputs draw from five signal families, namely recent routing, the routers of later layers applied to an earlier hidden state, hidden states, attention, and the next-token distribution.

Recent routing covers the current selection, moving averages at several time scales, and expert-to-expert transition tables from both the target layer and other layers. The second family, the *router lens*, is named by analogy with the logit lens [32] and the tuned lens [33]. Hidden states comprise residual-stream states at several layers along with their projections onto each router's row space. Attention covers past routing weighted by attention and signals from individual attention heads. The next-token distribution contributes its 50 largest probabilities.

We compare four predictors of increasing capacity over these five families. Each outputs, for every expert in every layer, the probability that the expert is selected at step $$t+N$$.

- **Linear Predictor.** The simplest, called the *linear predictor*, applies ridge regression over all signals. Ridge regression minimizes squared error with an $$L_2$$ penalty.
- **Streaming Multilayer Perceptron.** A streaming Multilayer Perceptron (MLP) over the current state and recent routing.
- **Streaming Transformer.** A one-layer streaming Transformer about the size of the Read-ME router. The streaming Transformer attends over the history of hidden states and their routing.
- **Searched Transformer.** A searched Transformer whose shape is tuned for each model and lead. The searched Transformer is tuned stage by stage over depth, width, input layers, window length, and whether it reads the next-token distribution, and for the next token it settles on two or four layers and a width of 512 or 1024.

The other three predictors are neural networks trained as multi-label classifiers with binary cross-entropy. The streaming MLP and the streaming Transformer are trained jointly across all scored leads. The *best predictor* at a lead is the best-performing of the four.

## 3. Experimental Setup

**Models.** We trace eighteen MoE models from ten labs (Table 1): sixteen chat models from 6.9B to 355B total parameters, and two non-chat models, DeepSeek-V3-Base and DeepSeek-R1-Zero, which extend the ceiling and linear-predictor analyses to 671B.[^dsv3] Trained nonlinear predictors, the ceiling over a window of tokens, and the caching experiments run on five fully analyzed checkpoints: Instella-MoE-16B-A3B-SFT, Instella-MoE-16B-A3B-Think, Moonlight-16B-A3B-Instruct, Qwen3-30B-A3B-Instruct-2507, and Qwen3-30B-A3B-Thinking-2507. Batching uses three of them, one per family. The router lens, refitting the linear predictor without one signal family, averaging the routes of four other branches of the same fork, and adding the true tokens up to step $$t+N$$ to a predictor's inputs also cover six further models: OLMoE-1B-7B-0125-Instruct, DeepSeek-V2-Lite-Chat, Kimi-Linear-48B-A3B-Instruct, Ling-mini-2.0, gpt-oss-20b, and Inkling-2-Mini. We measure how often experts return along the decoding path from which the forks branch on the eleven chat models outside the five fully analyzed checkpoints, as their forking runs saved the routing along that path while runs on the five kept only its tokens.

[^dsv3]: DeepSeek-V3-Base and DeepSeek-R1-Zero come from an earlier collection with its own prompt pool and split, with features stored after BF16 normalization.

**Table 1. Models We Trace.** The table lists the architecture of every model we trace: each row is one model, or a pair of checkpoints that share an architecture, and the columns give its lab, total and active parameters, MoE layers, experts $$E$$, and active experts $$k$$. Rows are grouped by lab and ordered by size. Every later table and figure keeps this order and colors models by lab, with a lab's second model drawn dashed or hatched and its third dotted.

| Model | Lab | Total / Active Params | MoE Layers | Experts $$E$$ | Active $$k$$ |
|---|---|---:|---:|---:|---:|
| OLMoE-1B-7B-0125-Instruct [34] | Ai2 | 6.9B / 1.3B | 16 | 64 | 8 |
| DeepSeek-V2-Lite-Chat [35] | DeepSeek | 15.7B / 2.4B | 26 | 64 | 6 |
| DeepSeek-V3-Base, DeepSeek-R1-Zero [36, 37] | DeepSeek | 671B / 37B | 58 | 256 | 8 |
| Instella-MoE-16B-A3B-SFT, Instella-MoE-16B-A3B-Think [38] | AMD | 16B / 2.8B | 26 | 64 | 6 |
| Moonlight-16B-A3B-Instruct [39] | Moonshot AI | 16B / 3.0B | 26 | 64 | 6 |
| Kimi-Linear-48B-A3B-Instruct [40] | Moonshot AI | 48B / 3.0B | 26 | 256 | 8 |
| Ling-mini-2.0 [41] | inclusionAI | 16.3B / 1.4B | 19 | 256 | 8 |
| gpt-oss-20b [42] | OpenAI | 21B / 3.6B | 24 | 32 | 4 |
| gpt-oss-120b [42] | OpenAI | 117B / 5.1B | 36 | 128 | 4 |
| Inkling-2-Mini [43] | Thinking Machines | 26.4B / 3.4B | 24 | 128 | 8 |
| Qwen3-30B-A3B-Instruct-2507, Qwen3-30B-A3B-Thinking-2507 [44] | Qwen | 30.5B / 3.3B | 48 | 128 | 8 |
| Qwen3-Next-80B-A3B-Instruct [45] | Qwen | 80B / 3.0B | 48 | 512 | 10 |
| GLM-4.5-Air [46] | Z.ai | 106B / 12B | 45 | 128 | 8 |
| GLM-4.5 [46] | Z.ai | 355B / 32B | 89 | 160 | 8 |
| MiMo-V2.6-Flash [47] | Xiaomi | 309B / 15B | 47 | 256 | 8 |

**Prompts.** We draw 1,000 chat prompts with quotas by domain and language, including code, conversation, Chinese instructions, math, medical questions, and structured data, evaluating each of the sixteen chat models on up to 1,000 of them. Predictors for models outside the five fully analyzed checkpoints use a 400-prompt subset, with 280 for training and 120 for testing. Prompts pass through each model's own chat template with its default settings.[^glm]

[^glm]: For GLM-4.5, those defaults mean thinking mode.

**Decoding and Forking.** We sample every prompt at temperature 0.8 with top-$$p$$ 0.95 and fork it at decoding steps 16, 64, and 256 into eight branches of up to 64 steps. Across the five fully analyzed checkpoints, this protocol yields about 14,000 fork points and 113,000 branches, fewer than the nominal 15,000 fork points because some responses end before step 256. At each fork point, we record hidden states at several layers, router outputs, attention weights, the 50 largest probabilities of the next-token distribution, and every selected expert.

**Predictor Training.** Predictors learn from full decoding paths of the training prompts, kept separate from the forks. The main runs train on 1,400 decoding paths per model, or 7,000 overall, and the data-scaling runs use up to 18,922. We fix hyperparameters and the choice of predictor on a validation split of the training prompts, training each configuration with a single seed.

**Evaluation.** We score predictors by captured share $$\kappa$$ and recall at $$N = 1, 2, 4,$$ and $$16$$ on test-prompt forks, splitting train and test by whole prompts to keep every fork of a prompt on one side and computing 95% bootstrap intervals by resampling prompts. Their half-widths are 0.003 to 0.016 for the ceiling on the sixteen chat models. On the five fully analyzed checkpoints and the six further models, they are 0.007 to 0.018 for the linear predictor's captured share and 0.3 to 0.7 steps for $$\tau$$ in Eq. (6). Predictors that add information from step $$t+N$$ use the 400-prompt subset for every model they cover and score target layers above layer 4.

**Cost Model.** The caching and batching experiments replay recorded routes from 120 held-out sequences per model through an event-level cost model that charges roofline compute on one MI250X die alongside expert transfers over 25, 50, and 200 GB/s links. Each MoE layer keeps its own cache of $$C$$ experts and loads every missing expert on demand. A step's time is the sum of its compute, its expert loads, and the predictor's cost, with no overlap between transfers and compute. Only decode steps are replayed, compute covers routed experts only, and decode time comes from the cost model.

## 4. Routing Predictability Across Leads

Past context tightly constrains expert routing one step ahead, and exact per-step predictability decays within dozens of steps. The active set of experts is also predictable from the past over a longer window of tokens. At the current token, the router lens of Section 2.3 applies the router of layer $$\ell+1$$ to the hidden state entering layer $$\ell$$, as speculative expert loading does in Mixtral offloading [7, 48]. Without any training, it already nearly solves routing across adjacent layers, picking about 83% of the experts that layer $$\ell+1$$ selects on the five fully analyzed checkpoints and 77% to 89% on the six further models. Next-layer preloading in deployed systems succeeds because of this cross-layer structure [8, 15, 25], which our models share with Mixtral as Read-ME observed [26].

### 4.1 Next-Token Ceiling and Its Decay

One step ahead, the past fixes most of the variation in expert activation across the sixteen chat models. The median next-token ceiling $$\rho(1)$$ is about 0.90, and no chat model falls below 0.86 (Table 2). Measured by recall on the five fully analyzed checkpoints, a perfect predictor would identify about 95% of the selected experts one step ahead. Two estimates that err in opposite directions bracket this optimum. A plug-in estimate, which ranks experts by their frequency across the eight branches it is scored on, gives 94.3% to 96.4%, while holding out one branch at a time gives 93.2% to 95.7%.

**Table 2. Per-Model Results.** The table gives the headline results for every model: each row is one model, and the columns give the ceiling at $$N = 1$$ and $$N = 64$$, routing memory $$\tau$$ in steps (Section 4.2), and the linear predictor's captured share $$\kappa$$ and top-$$k$$ recall at $$N = 1$$. The linear columns come from the 400-prompt subset for rows outside the five fully analyzed checkpoints, except DeepSeek-V3-Base and DeepSeek-R1-Zero, which use their own collection.

| Model | Ceiling $$\rho(1)$$ | Ceiling $$\rho(64)$$ | Routing Memory $$\tau$$ (Steps) | Linear $$\kappa$$ | Linear Top-$$k$$ Recall |
|---|---:|---:|---:|---:|---:|
| OLMoE-1B-7B-0125-Instruct | 0.90 | 0.18 | 7.2 | 0.46 | 66% |
| DeepSeek-V2-Lite-Chat | 0.86 | 0.12 | 7.4 | 0.33 | 53% |
| DeepSeek-V3-Base | 0.77 | 0.12 | 4.4 | 0.17 | 33% |
| DeepSeek-R1-Zero | 0.87 | 0.09 | 8.6 | 0.15 | 34% |
| Instella-MoE-16B-A3B-SFT | 0.90 | 0.16 | 10.8 | 0.40 | 60% |
| Instella-MoE-16B-A3B-Think | 0.92 | 0.18 | 13.5 | 0.39 | 61% |
| Moonlight-16B-A3B-Instruct | 0.92 | 0.27 | 10.8 | 0.52 | 69% |
| Kimi-Linear-48B-A3B-Instruct | 0.89 | 0.18 | 8.7 | 0.23 | 42% |
| Ling-mini-2.0 | 0.94 | 0.25 | 13.8 | 0.27 | 46% |
| gpt-oss-20b | 0.87 | 0.16 | 6.9 | 0.51 | 70% |
| gpt-oss-120b | 0.90 | 0.15 | 9.2 | 0.33 | 53% |
| Inkling-2-Mini | 0.88 | 0.17 | 7.7 | 0.36 | 60% |
| Qwen3-30B-A3B-Instruct-2507 | 0.94 | 0.33 | 13.6 | 0.46 | 65% |
| Qwen3-30B-A3B-Thinking-2507 | 0.92 | 0.21 | 12.1 | 0.49 | 67% |
| Qwen3-Next-80B-A3B-Instruct | 0.95 | 0.30 | 15.5 | 0.30 | 49% |
| GLM-4.5-Air | 0.89 | 0.12 | 10.2 | 0.25 | 46% |
| GLM-4.5 | 0.90 | 0.12 | 10.7 | 0.24 | 45% |
| MiMo-V2.6-Flash | 0.91 | 0.17 | 10.2 | 0.27 | 48% |

Beyond one step, exact route predictability drops at every lead across all sixteen chat models (Figure 3). The ceiling falls to a median $$\rho(64)$$ of 0.18, and even the most predictable chat model reaches only 0.33 at 64 steps ahead. Although consecutive tokens reuse experts [29], the exact route remains predictable only over a few dozen steps.

![Ceiling Against Steps Ahead](/images/moe-routing/fig_ceiling.svg)

**Figure 3.** Each curve plots one chat model's ceiling $$\rho(N)$$ against steps ahead $$N$$ on a log scale, for all sixteen chat models. Shaded bands give bootstrap intervals, and lab colors and line styles follow Table 1.

### 4.2 Routing Memory

Models differ mainly in how fast the ceiling decays. To compare decay rates on a scale with a natural floor, we estimate the mutual information between the decoding state at a fork point and each expert's activation at $$t+N$$. Each estimate uses activation frequencies across branches with a jackknife bias correction, and we sum over experts and average over layers. We fit

$$
I(N) \approx I_\infty + (I_0 - I_\infty)\, e^{-N/\tau}, \tag{6}
$$

where $$I_0$$ is the information at the fork point, $$I_\infty$$ is the part fixed by the prompt alone, and the *routing memory* $$\tau$$ is the number of steps needed for the information above that floor to fall by a factor of $$e$$.

Within the gpt-oss and Qwen3 families, larger models have longer routing memory, whereas rankings across labs do not follow model size (Figure 4). Within each family, gpt-oss-120b exceeds gpt-oss-20b, and Qwen3-Next-80B-A3B-Instruct exceeds the two Qwen3-30B-A3B checkpoints, reaching the longest routing memory at 15.5 steps. Across labs, Ling-mini-2.0, with 1.4B active parameters, reaches 13.8 steps, longer than every model above 100B total parameters. The sixteen chat models fall into three groups whose confidence intervals do not overlap, at 12.1 to 15.5 steps, 10.2 to 10.8 steps, and 6.9 to 9.2 steps, with gpt-oss-20b the shortest (Table 2).

![Per-Model Ceiling, Routing Memory, and Linear Captured Share](/images/moe-routing/fig_overview.svg)

**Figure 4.** Panels (a), (b), (c), and (d) plot the ceiling at $$N = 1$$, the ceiling at $$N = 64$$, routing memory in steps, and the linear captured share at $$N = 1$$ on the horizontal axis, with one row for each of the eighteen MoE models. Each bar is labeled with its value, which Table 2 also lists. Lab colors and hatches follow Table 1.

### 4.3 Expert Recurrence

The same experts keep returning along a decoding path long after branches diverge on their exact routes. We measure *return lift* as how many times more likely than chance an expert selected at step $$t$$ is to be selected again at step $$t+N$$ along the decoding path, and *branch agreement* as the share of experts chosen by any of a fork's eight branches that all eight select. At the median across the eleven models whose decoding path was saved, a selected expert is 7.0 times as likely as chance to return one step later and still 3.9 times as likely 64 steps later, with lift remaining above chance on each of these models (Figure 5a). Return lift is largest on models with many experts per layer, such as Qwen3-Next-80B-A3B-Instruct, where a random expert is rarely selected. By contrast, branch agreement starts at 69% to 85% right after a fork and nearly vanishes by 64 steps on all sixteen chat models, tracking the ceiling (Figure 5b).

![Expert Recurrence, Branch Agreement, and Window Usage](/images/moe-routing/fig_experts.svg)

**Figure 5.** Panel (a) plots the return lift against steps ahead $$N$$ on log scales for the eleven models whose decoding path was saved. Panel (b) plots branch agreement against $$N$$ for all sixteen chat models. Panel (c) plots the share of a layer's experts that one branch uses within a 64-token window on the horizontal axis, with one row per chat model. The line sample beside each name in panel (c) is the legend of panels (a) and (b), and the dotted line in panel (a) marks chance. Lab colors, line styles, and hatches follow Table 1.

### 4.4 Window Ceiling

Aggregating expert usage over a window of tokens restores predictability almost to the next-token ceiling. A prefetcher planning ahead needs every expert a branch uses within a token window, and applying Eq. (2) to that set gives the *window ceiling*. Over a 64-token window, it ranges from 0.89 to 0.95 on the five fully analyzed checkpoints, nearly matching the next-token ceiling because per-step sampling noise averages out across tokens.

A window also narrows the candidate set, especially on models with many experts. Within a 64-token window, one branch uses about a quarter of each layer's experts on Qwen3-Next-80B-A3B-Instruct, compared with nearly all on DeepSeek-V2-Lite-Chat (Figure 5c). Prior systems already maintain working sets of this kind for neurons [14] and experts [49], and consecutive chain-of-thought stages activate coherent sets of experts [50].

## 5. Captured Share of Trained Predictors

Trained predictors recover about half of the predictable routing variance one step ahead and a smaller share at longer leads. Neither extra training data, up to 18,922 decoding paths, nor greater model capacity, up to four layers of width 1,024, closes this gap. The remainder is recoverable only by simulating future sampling.

### 5.1 Best Predictor

The best predictor captures its largest share one step ahead, while at 16 steps the linear predictor leads (Section 5.2). On the five fully analyzed checkpoints, captured share is $$\kappa = 0.55$$ one step ahead, 0.39 at $$N = 2$$, 0.26 at $$N = 4$$, and 0.35 at $$N = 16$$ (Figure 6). One step ahead, it identifies about 70% of the selected experts, against the perfect-predictor recall of Section 4.1.

![Routing Variance Split by the Best Predictor](/images/moe-routing/fig_captured.svg)

**Figure 6.** Each bar plots the share of routing variance against lead $$N$$ on the five fully analyzed checkpoints, split into three stacked parts, with the captured share $$\kappa$$ labeled above. The part the best predictor explains is coral, the predictable part it misses is violet, and the part no predictor can explain is gray.

Captured share varies across model families and changes little between instruction-tuned and reasoning-tuned checkpoints of the same family (Figure 7). One step ahead, the best predictor reaches about 0.6 on Moonlight-16B-A3B-Instruct and the two Qwen3-30B-A3B checkpoints, and about 0.45 on the two Instella-MoE-16B-A3B checkpoints.

![Best Predictor's Captured Share per Checkpoint](/images/moe-routing/fig_models_kappa.svg)

**Figure 7.** Grouped bars plot the best predictor's captured share against checkpoint at $$N = 1, 2, 4,$$ and $$16$$ on the five fully analyzed checkpoints, with each bar's value labeled above. Bars grow paler from $$N = 1$$ to $$N = 16$$ within each group, error bars give bootstrap intervals, and lab colors and hatches follow Table 1.

How much of the routing the past fixes and how much a predictor recovers are separate properties of a model. One step ahead, the linear predictor's captured share falls with the number of experts per layer across the sixteen chat models (rank correlation $$-0.71$$, $$p = 0.002$$), whereas the next-token ceiling does not (0.40, $$p = 0.13$$, Figure 4d). Ling-mini-2.0 and Qwen3-Next-80B-A3B-Instruct, with 256 and 512 experts, capture at most 0.30 yet have among the highest ceilings. DeepSeek-V2-Lite-Chat is the exception, capturing only 0.33 with 64 experts. Within the gpt-oss family (both evaluated on the 400-prompt subset), gpt-oss-120b has 128 experts per layer against 32 for gpt-oss-20b, and shows a longer routing memory yet a lower captured share, at 0.33 against 0.51.

On the six further models, copying the current route does worse than predicting the average, with a captured share of $$-0.76$$ to $$-0.30$$. It identifies 26% to 44% of the selected experts, against 42% to 70% for the linear predictor. On DeepSeek-V3-Base and DeepSeek-R1-Zero, the linear predictor captures only 0.15 to 0.17 despite DeepSeek-R1-Zero's typical ceiling. At 16 steps, its captured share on the five fully analyzed checkpoints and the six further models ranges from 0.12 on DeepSeek-V2-Lite-Chat to 0.41 on Moonlight-16B-A3B-Instruct.

### 5.2 Effect of Data, Architecture, and Predictor Cost

Past a minimum amount of training data, no change to data volume, predictor architecture, or input signals raises $$\kappa$$ on the five fully analyzed checkpoints by more than about 0.02 over the best predictor at $$N = 1$$ or $$N = 16$$ (Figure 8). Too little data hurts. A predictor trained on 400 decoding paths per model for the same number of updates as the main runs overfits, whereas 1,400 decoding paths per model recover the loss. Beyond that point, moving from 7,000 to 14,000 decoding paths in total under a fixed update budget leaves $$\kappa$$ unchanged, and 18,922 under the same budget lowers it slightly. One step ahead, the searched Transformer gains 0.02 over the streaming Transformer, then falls 0.02 to 0.04 below it at longer leads, while at 16 steps the linear predictor beats both. Output averaging, merged linear and nonlinear predictors, and signals from individual attention heads each stay within the same bound.

![Effect of Training, Architecture, and Signal Changes](/images/moe-routing/fig_ablation.svg)

**Figure 8.** Panel (a) plots the change in $$\kappa$$ at $$N = 1$$ on the horizontal axis, with one row per intervention and rows with large changes in a lower block on a wider scale. Panel (b) plots the same change at $$N = 16$$ on the horizontal axis. A paired change compares the two configurations in its row, and a point estimate compares against the best predictor. Filled coral dots are paired changes with bootstrap error bars, hollow dots are point estimates, and the gray band marks changes within $$\pm 0.02$$.

Lightweight predictors needed for cheap deployment retain much less of the captured share one step ahead, while staying closer to their teachers at 16 steps. To test low-latency deployment, we distilled 120 students from the best nonlinear predictors of the five fully analyzed checkpoints. The top student, an MLP of width 8, reaches $$\kappa \approx 0.23$$ one step ahead, against 0.55 for its teacher. At 16 steps it reaches 0.27 against 0.30, and the linear predictor reaches 0.35 there.

### 5.3 Contribution of Signal Families

The next-token distribution drives one-step prediction as a proxy for the next token, and its contribution fades at longer leads. To measure each signal family's contribution, we remove it from the linear predictor, refit on the remaining signals, and record the resulting drop in captured share. Recent routing forms the base of every refit, while the router lens is removed alongside the hidden states from which it is computed. One step ahead, removing the next-token distribution costs 0.03 to 0.10 in captured share on each of the five fully analyzed checkpoints and six further models (Figure 9), along with about five points of recall. Dropping hidden states costs at most 0.05, on gpt-oss-20b, and dropping attention signals costs under 0.005. At $$N = 16$$, no signal family changes captured share by more than about 0.02. Architecture search confirms this shift, as the searched Transformer reads the next-token distribution at $$N = 1$$ on all five fully analyzed checkpoints and on none at $$N = 4$$ or $$N = 16$$.

![Captured Share Lost When One Signal Family Is Removed](/images/moe-routing/fig_signals.svg)

**Figure 9.** Bars plot the captured share lost against the signal family dropped when the linear predictor is refit, as the median at $$N = 1$$ and $$N = 16$$ over the five fully analyzed checkpoints and the six further models. Dark bars are $$N = 1$$, light bars are $$N = 16$$, and each gray dot is one model.

### 5.4 Information Missing Before Sampling

An *information ladder* shows that the main missing piece far ahead is the target token itself, while one step ahead the target layer's own state contributes far more. Because the model computes the route at $$t+N$$ deterministically once the $$N$$ tokens are sampled, we train separate predictors on progressively more of what the target layer sees as decoding unfolds, from features at step $$t$$ to the true token at $$t+N$$, earlier-layer states at $$t+N$$, and the hidden state entering the target layer. Sixteen steps ahead, the true target token lifts recall from 40% to 56% on the five fully analyzed checkpoints, the largest gain from any sampled token, consistent with routing depending largely on token identity [51] (Figure 10a). Across the five fully analyzed checkpoints and the six further models, recall at that lead spans 22% to 42% without the token and 40% to 66% with it. The other true tokens between $$t$$ and $$t+N$$ add at most one point, and the target layer's own input state reaches 99.4%.

One step ahead, the true next token adds only about one point on the five fully analyzed checkpoints and 1 to 3 points on the six further models because the next-token distribution already carries most of that signal, whereas the target layer's own state adds several times more.

![Information Ladder and Branch Averaging](/images/moe-routing/fig_ladder.svg)

**Figure 10.** Panel (a) plots recall against the predictor's inputs at $$N = 1$$ and $$N = 16$$, as each bar pair adds one piece of information from step $$t+N$$. Panel (b) plots captured share against lead for the best nonlinear predictor and for an oracle that also averages the routes of four other branches. Bars are coral for inputs at step $$t$$ and violet for information from step $$t+N$$ or from other branches, the paler bar of each pair in panel (a) is $$N = 1$$, and error bars in panel (b) give bootstrap intervals.

Averaging hindsight branches shows that the remainder is recoverable from the past only by simulating future sampling. The optimal predictor is the conditional mean $$q$$, the expected route over all branches from a state, and a predictor at step $$t$$ can only approximate it without the future tokens themselves. To test this in hindsight, we average routes across four branches of a fork, disjoint from the four branches used for scoring, and combine that average with the best nonlinear predictor. One step ahead, the four branches alone capture 0.96 to 0.98 of the ceiling on the five fully analyzed checkpoints and the six further models, and combining them with the predictor reaches $$\kappa = 0.98$$ (Figure 10b). At $$N = 16$$, the combination captures more than twice what the predictor alone reaches.

### 5.5 Predictability Across Training Stages

Request-level captured share barely changes across training stages, shifting by at most 0.023 between neighboring stages with no consistent direction (Figure 11a). We evaluate eleven checkpoints from three families by feeding identical text to every stage, as raw continuations for base models and through chat templates for post-trained models, and fitting a predictor to infer which experts a request uses over a 64-token window from its prompt. These stages span pretraining, midtraining, the released base, Supervised Fine-Tuning (SFT), Direct Preference Optimization (DPO), and a reasoning stage trained with RL on Instella-MoE, base and instruct on Moonlight, and base, instruct, and thinking on Qwen3-30B-A3B.

![Predictability Across Training Stages](/images/moe-routing/fig_stages.svg)

**Figure 11.** Panel (a) plots request-level captured share against training stage over a 64-token window, grouped by family. Panel (b) plots the captured share of a predictor trained on the row stage and tested on the column stage over a 256-token window, one matrix per family. Error bars in panel (a) give bootstrap intervals, cells in panel (b) shade toward the lab color as captured share rises, and gray cells marked $$<0$$ are worse than predicting the average. Lab colors follow Table 1.

In contrast to the stable captured share, a predictor fitted over a 256-token window transfers across stages only within post-training on Instella-MoE and Qwen3-30B-A3B (Figure 11b). Preference tuning and RL preserve the mapping from prompt to experts, whereas the step from base to SFT breaks it. Moonlight keeps partial transfer across that boundary, at 0.60 from base to instruct and 0.55 back, compared to 0.91 and 0.72 when refit. On Instella-MoE, a predictor fitted on SFT, DPO, or reasoning stays within 0.01 of a refit predictor on the other two stages. Predictors from any of the three pretraining-side stages drop to 0.28 to 0.37 on post-trained stages, and those fitted after SFT perform worse than predicting the average on the base model. Qwen3-30B-A3B shows the same boundary, with instruct and thinking sharing most of the mapping at 0.66 against about 0.9 when refit. Transfer to the base model drops to 0.23 from instruct and below zero from thinking, against 0.42 when refit.

Per step, post-trained checkpoints keep longer routing memory than their base models across the nineteen checkpoints of all six families that release multiple stages (Table 3). Alongside the three families above, these include OLMoE across base, SFT, DPO, and Reinforcement Learning with Verifiable Rewards (RLVR) stages, together with base and chat models from Kimi-Linear and Ling-mini-2.0. The checkpoints marked † in Table 3 fail our generation-quality check. The four of them before post-training loop or drift, although their forked branches repeat only 5% to 8% of their 4-grams, and Instella-MoE-16B-A3B-DPO makes systematic errors in its Chinese explanations. Without the marked rows, the comparison still holds on the families whose base model passes, namely OLMoE, Kimi-Linear, Ling-mini-2.0, and Qwen3-30B-A3B. On Instella-MoE, routing memory nearly doubles from the checkpoints before post-training to the reasoning stage, with the main jump at SFT, whereas it grows least on Qwen3-30B-A3B, whose base model already reaches 11.2 steps. Across all six families, the next-token ceiling climbs from the base model to the first post-trained stage and then holds, while the linear predictor's captured share follows no common direction.

**Table 3. Per-Step Results for Every Released Training Stage.** The table compares the released training stages of each family: each row is one checkpoint, and the columns give the ceiling at $$N = 1$$ and $$N = 64$$, routing memory $$\tau$$ in steps, and the linear captured share $$\kappa$$. The linear captured share of rows outside the five fully analyzed checkpoints comes from the 400-prompt subset. A † marks a checkpoint that failed our generation-quality check.

| Model and Stage | Ceiling $$\rho(1)$$ | Ceiling $$\rho(64)$$ | Routing Memory $$\tau$$ (Steps) | Linear $$\kappa$$ |
|---|---:|---:|---:|---:|
| OLMoE-1B-7B-0125 (Base) | 0.85 | 0.21 | 5.3 | 0.43 |
| OLMoE-1B-7B-0125-SFT | 0.89 | 0.24 | 6.0 | 0.45 |
| OLMoE-1B-7B-0125-DPO | 0.89 | 0.17 | 6.6 | 0.46 |
| OLMoE-1B-7B-0125-Instruct (RLVR) | 0.90 | 0.18 | 7.2 | 0.46 |
| Instella-MoE-16B-A3B-Pretrain† | 0.87 | 0.23 | 7.0 | 0.40 |
| Instella-MoE-16B-A3B-Midtrain† | 0.89 | 0.28 | 7.2 | 0.41 |
| Instella-MoE-16B-A3B-Base† | 0.88 | 0.29 | 6.6 | 0.40 |
| Instella-MoE-16B-A3B-SFT | 0.90 | 0.16 | 10.8 | 0.40 |
| Instella-MoE-16B-A3B-DPO† | 0.91 | 0.17 | 10.6 | 0.35 |
| Instella-MoE-16B-A3B-Think | 0.92 | 0.18 | 13.5 | 0.39 |
| Moonlight-16B-A3B (Base)† | 0.89 | 0.35 | 7.2 | 0.45 |
| Moonlight-16B-A3B-Instruct | 0.92 | 0.27 | 10.8 | 0.52 |
| Kimi-Linear-48B-A3B-Base | 0.83 | 0.21 | 5.4 | 0.27 |
| Kimi-Linear-48B-A3B-Instruct | 0.89 | 0.18 | 8.7 | 0.23 |
| Ling-mini-base-2.0 | 0.89 | 0.23 | 7.7 | 0.32 |
| Ling-mini-2.0 | 0.94 | 0.25 | 13.8 | 0.27 |
| Qwen3-30B-A3B-Base | 0.91 | 0.29 | 11.2 | 0.35 |
| Qwen3-30B-A3B-Instruct-2507 | 0.94 | 0.33 | 13.6 | 0.46 |
| Qwen3-30B-A3B-Thinking-2507 | 0.92 | 0.21 | 12.1 | 0.49 |

## 6. Expert Caching and Batching with Predicted Routes

Replaying recorded routes through the event-level cost model shows that route prediction reduces modeled decode time for single-user expert caching over slow links, and planning over token windows increases these savings. At larger batch sizes, the benefit of route prediction shrinks.

### 6.1 Single-User Caching over Slow Links

Knowing future routes would cut expert traffic sharply. With a cache of $$C = 4k$$ experts per layer at batch size 1, Belady's offline optimum [52], which evicts the expert needed furthest in the future, moves 52% fewer bytes than Least Recently Used (LRU) eviction and cuts modeled decode time by 48% over a 25 GB/s link. The byte gap ranges from 41% to 62% at batch sizes 8 and 32 and from 35% to 52% for caches of $$k$$ to $$8k$$ experts per layer. Read-ME approximates this optimum with its exact routes [26].

Prediction-driven eviction recovers part of that gap for a single user over a slow link. At batch size 1 on a 25 GB/s link, a simple eviction policy saves 12% of modeled decode time over the better of LRU and Least Frequently Used (LFU) eviction with a next-step predictor, and 14% with a predictor of expert use within the next 16 tokens (Figures 12 and 13). These savings recover 25% and 29% of the modeled decode time that Belady's optimum saves. Across the five fully analyzed checkpoints, the next-step predictor saves 11% to 15%, while the 16-step predictor peaks at 20% on Moonlight-16B-A3B-Instruct. The policy blends each expert's past use with its predicted use, refreshes the prediction every few steps, and reverts to LRU when it falls more than 5% behind a shadow LRU. All policy settings are fixed on separate validation sequences. Its predictors are small MLPs and one-layer Transformers trained directly on the eviction target, and we charge their cost against the savings.

![Per-Model Cache Savings](/images/moe-routing/fig_models_cache.svg)

**Figure 12.** Bars plot net modeled decode time saved against checkpoint for the next-step and 16-step predictors, at batch size 1, a 25 GB/s link, and a cache of $$4k$$ experts per layer, with each bar's value labeled above. The paler bar of each pair is the 16-step predictor, error bars give bootstrap intervals, and lab colors and hatches follow Table 1.

These gains concentrate in the slow-link regime of edge inference. Local inference that offloads to CPU memory [53] and on-device inference that reads from flash [15, 16] both serve one user over links slower than 25 GB/s, where SSD reads dominate decode energy [54]. As the link speeds up to 50 and 200 GB/s, the saving shrinks to 9% and 2% with the next-step predictor and to 11% and 5% with the 16-step predictor.

![Modeled Decode Time Under Each Eviction Policy](/images/moe-routing/fig_cache.svg)

**Figure 13.** Panel (a) plots modeled decode time per step against the expert loading link at batch size 1 under LRU, LFU, and prediction-driven eviction with the next-step predictor. Panel (b) plots the same time against the link at batch size 8. Each time includes expert compute, expert loading, and predictor cost. LRU is light sand, LFU is sand, and prediction-driven eviction is coral, with its saving over the better of LRU and LFU labeled above each link.

### 6.2 Planning over Windows of Tokens

Prediction pays off more when planning over a window of tokens than when predicting step by step. The 16-step predictor captures less than half as much of its ceiling as the next-step predictor, about 0.2 versus 0.45, yet it saves more modeled decode time. Because a cache holds an expert across many steps, eviction only needs to know whether an expert will be used somewhere in the coming steps, and the window ceiling stays high. The window set is also small, as a 64-token window touches only part of each layer's experts on most of the sixteen chat models (Figure 5c).

Eviction depends more on ranking experts near the cache boundary than on scoring every expert accurately. Across 66 comparisons where one predictor had a higher $$\kappa$$ than another, only 28 also moved fewer bytes, because $$\kappa$$ scores every expert. Our most accurate predictor cost more to run than it saved.

### 6.3 Larger Batch Sizes

**Batching with Predicted Routes.** On the five fully analyzed checkpoints at batch size 8, the cache saving falls to 1.6% to 2.3% with the next-step predictor (Figure 13b) and 0.7% to 1.4% with the 16-step predictor. On the three checkpoints used for batching, composing batches of 32 requests by predicted demand cuts the busiest GPU's load by only 1.2% to 1.5% compared with random batches.

**Load Balance of Random Batches.** In a random batch of $$B$$ requests, the random part of each GPU's load grows as $$\sqrt{B}$$ while the mean grows as $$B$$. The busiest GPU's excess relative to the mean therefore shrinks as $$B^{-1/2}$$. Replaying recorded routing on eight GPUs under DeepSeek's Expert Parallelism Load Balancer (EPLB) [19] with $$B$$ from 8 to 128 gives log-log slopes of $$-0.50$$ to $$-0.53$$. Measured kernel times narrow the gain further, since on an MI250X an expert's kernel time stays flat up to about 280 to 450 tokens. A router trained for locality gains more by changing the router itself. In Read-ME's model, 2,921 of 4,096 tokens keep the previous token's expert, compared with 850 in Mixtral [26].

### 6.4 Choosing When to Predict

Loading the next layer's experts needs no trained predictor, since the router lens already picks about 83% of them. Predicting future steps pays off for a single user over a link of 25 GB/s or slower, where a small predictor trained on the eviction target over the next 16 tokens saves 14% of modeled decode time, and predictors are compared by the bytes they save rather than by $$\kappa$$. At batch size 8 or over a 200 GB/s link, the saving falls to 5% or less, and LRU or LFU eviction performs nearly as well.

## 7. Related Work

**Routing Locality.** Consecutive tokens in MoE routing tend to reuse experts [29, 30], demonstrating strong locality that makes part of the future route predictable. Expert pruning keeps a fixed subset of experts per task [55]. Successive chain-of-thought stages also activate coherent expert sets [50]. Other studies show that token identity drives much of the routing [51] and that experts in one layer predict those in the next [56]. Some routers are trained for locality [26, 57]. We turn these correlations into a ceiling and a captured share. Liang et al. bound how well a fixed expert set or a cache with future knowledge covers a segment of the realized decoding path [29]. Those bounds are scored on a single sampled path, whereas the ceiling conditions only on the past and removes sampling noise by forking.

**Expert Offloading and Prediction.** In offloading engines and on-device systems [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 53] that store most experts in slower memory for on-demand loading, existing expert predictors target the current token. They operate on routes already fixed by that token. Before a token's layers run, several systems predict its experts through the next layer's router [7, 25], and other work scores every layer at once with a single network [26, 27, 28]. We extend this approach to future tokens, where part of the route remains random, and score predictors against the resulting ceiling.

**Caching and Speculative Loading.** Belady's offline optimum bounds eviction [52]. To guide general caching, prior work uses learned predictions of future demand [58], which also inform MoE expert caching [59, 60]. Other work speculates on future experts from internal states [31], and a draft model's tokens have been used to predict them [21, 22]. SpecMD benchmarks prefetch and eviction policies and finds that expert access defies LRU-style recency [61]. We replay predicted routes under a cost model that charges for the predictor itself and measure how much of the missing routing information such speculation would have to supply.

## 8. Conclusion

How far ahead an MoE model's computation is decided varies across models and extends further in post-trained checkpoints than in their base models. Prediction error alone conflates the knowable share of future routing with how much a predictor recovers. We therefore separate what sampling decides from the variance fixed by prior tokens. Across sixteen chat models, prior context fixes most of next-token routing, while that share shrinks steadily further ahead. The same experts keep returning in the eleven models whose decoding path was saved. On the five fully analyzed checkpoints, the best predictor captures about half of the next-token ceiling, and extra data or capacity does not raise that share. The remainder can only be recovered by simulating the tokens not yet sampled. In expert loading, batching gains little from routing prediction. Predicted routes save modeled decode time when a single user waits on a slow link, with the largest gains coming from planning over windows of tokens.

## 9. Discussion

**Speculative Decoding.** Unsampled tokens account for the largest gap in routing information at long leads. A draft model supplies these tokens for prefetching [21] and for budgeting verification by expert cost [22]. Whether a draft model or an early-exit pass can predict them at a cost below the transfer time saved remains an open question.

**Serving and RL.** The stable request-level captured share in Section 5.5 is consistent with how MoE-GPS plans expert replicas from aggregate routing statistics [20]. In RL, routing replay [23] and route-driven load balancing [24] act on this same request-level routing.

**Routing Design.** The expert reuse in Section 4.3 and the small window sets in Figure 5c point to redundancy, as each request draws repeatedly on a narrow working set while other experts remain idle. A router or architecture that spreads a request's routing over more experts across a window of tokens puts more of the model's capacity to work. Return lift and the share of experts one branch uses within a window measure how far a design moves in that direction. Such designs pull against the locality that Read-ME and Sticky Routing train for [26, 57] to make experts easier to cache. Where the right balance between routing diversity and locality lies for quality and cost remains open.

## References

1. DeepSeek-AI. [DeepSeek-V4: Towards Highly Efficient Million-Token Context Intelligence](https://arxiv.org/abs/2606.19348). arXiv, 2026.
2. Kimi Team. [Kimi K3: Open Frontier Intelligence](https://arxiv.org/abs/2607.24653). arXiv, 2026.
3. Qwen Team. [Qwen3.8-2.4T-A95B](https://huggingface.co/Qwen/Qwen3.8-2.4T-A95B). Model card, 2026.
4. GLM-5 Team. [GLM-5: from Vibe Coding to Agentic Engineering](https://arxiv.org/abs/2602.15763). arXiv, 2026.
5. Thinking Machines Lab. [Inkling Model Card](https://thinkingmachines.ai/model-card/inkling/). Model card, 2026.
6. Noam Shazeer et al. [Outrageously Large Neural Networks: The Sparsely-Gated Mixture-of-Experts Layer](https://arxiv.org/abs/1701.06538). ICLR, 2017.
7. Artyom Eliseev and Denis Mazur. [Fast Inference of Mixture-of-Experts Language Models with Offloading](https://arxiv.org/abs/2312.17238). arXiv, 2023.
8. Ranggi Hwang et al. [Pre-gated MoE: An Algorithm-System Co-Design for Fast and Scalable Mixture-of-Expert Inference](https://arxiv.org/abs/2308.12066). ISCA, 2024.
9. Leyang Xue et al. [MoE-Infinity: Efficient MoE Inference on Personal Machines with Sparsity-Aware Expert Cache](https://arxiv.org/abs/2401.14361). arXiv, 2024.
10. Xiaoniu Song et al. [ProMoE: Fast MoE-Based LLM Serving Using Proactive Caching](https://arxiv.org/abs/2410.22134). arXiv, 2024.
11. Peng Tang et al. [HOBBIT: A Mixed Precision Expert Offloading System for Fast MoE Inference](https://arxiv.org/abs/2411.01433). arXiv, 2024.
12. Hanfei Yu et al. [Taming Latency-Memory Trade-Off in MoE-Based LLM Serving via Fine-Grained Expert Offloading](https://arxiv.org/abs/2502.05370). EuroSys, 2026.
13. Shiyi Cao et al. [MoE-Lightning: High-Throughput MoE Inference on Memory-Constrained GPUs](https://arxiv.org/abs/2411.11217). ASPLOS, 2025.
14. Keivan Alizadeh et al. [LLM in a Flash: Efficient Large Language Model Inference with Limited Memory](https://arxiv.org/abs/2312.11514). ACL, 2024.
15. Rongjie Yi et al. [EdgeMoE: Empowering Sparse Large Language Models on Mobile Devices](https://arxiv.org/abs/2308.14352). IEEE Transactions on Mobile Computing, 2025.
16. Zhenliang Xue et al. [PowerInfer-2: Fast Large Language Model Inference on a Smartphone](https://arxiv.org/abs/2406.06282). arXiv, 2024.
17. Haodong Wang et al. [D²MoE: Dual Routing and Dynamic Scheduling for Efficient On-Device MoE-Based LLM Serving](https://arxiv.org/abs/2504.15299). MobiCom, 2025.
18. Guoying Zhu et al. [SMoE: An Algorithm-System Co-Design for Pushing MoE to the Edge via Expert Substitution](https://arxiv.org/abs/2508.18983). ISCA, 2026.
19. DeepSeek-AI. [Expert Parallelism Load Balancer (EPLB)](https://github.com/deepseek-ai/EPLB). GitHub, 2025.
20. Haiyue Ma et al. [MoE-GPS: Guidlines for Prediction Strategy for Dynamic Expert Duplication in MoE Load Balancing](https://arxiv.org/abs/2506.07366). arXiv, 2025.
21. Liangkun Chen et al. [SP-MoE: Speculative Decoding and Prefetching for Accelerating MoE-Based Model Inference](https://arxiv.org/abs/2510.10302). arXiv, 2025.
22. Bradley McDanel et al. [MoE-Spec: Expert Budgeting for Efficient Speculative Decoding](https://arxiv.org/abs/2602.16052). arXiv, 2026.
23. Wenhan Ma et al. [Stabilizing MoE Reinforcement Learning by Aligning Training and Inference Routers](https://arxiv.org/abs/2510.11370). ICML, 2026.
24. Chao Jin et al. [ReLibra: Routing-Replay-Guided Load Balancing for MoE Training in Reinforcement Learning](https://arxiv.org/abs/2605.08639). arXiv, 2026.
25. OpenBMB. [MiniCPM-V 4.7 (35B-A3B)](https://huggingface.co/openbmb/MiniCPM-V-4.7-35B-A3B). Model card, 2026.
26. Ruisi Cai et al. [Read-ME: Refactorizing LLMs as Router-Decoupled Mixture of Experts with System Co-Design](https://arxiv.org/abs/2410.19123). NeurIPS, 2024.
27. Xin He et al. [ExpertFlow: Efficient Mixture-of-Experts Inference via Predictive Expert Caching and Token Scheduling](https://arxiv.org/abs/2410.17954). DAC, 2026.
28. Zhixu Du et al. [SiDA-MoE: Sparsity-Inspired Data-Aware Serving for Efficient and Scalable Large Mixture-of-Experts Models](https://arxiv.org/abs/2310.18859). MLSys, 2024.
29. Jingcong Liang et al. [Not All Models Suit Expert Offloading: On Local Routing Consistency of Mixture-of-Expert Models](https://arxiv.org/abs/2505.16056). ICLR, 2026.
30. Yingnan Zhao et al. [A Spatio-Temporal Expert Prefetching Framework for Efficient MoE-Based LLM Inference](https://arxiv.org/abs/2606.15453). arXiv, 2026.
31. Vivan Madan et al. [Speculating Experts Accelerates Inference for Mixture-of-Experts](https://arxiv.org/abs/2603.19289). arXiv, 2026.
32. nostalgebraist. [Interpreting GPT: The Logit Lens](https://www.lesswrong.com/posts/AcKRB8wDpdaN6v6ru/interpreting-gpt-the-logit-lens). LessWrong, 2020.
33. Nora Belrose et al. [Eliciting Latent Predictions from Transformers with the Tuned Lens](https://arxiv.org/abs/2303.08112). arXiv, 2023.
34. Niklas Muennighoff et al. [OLMoE: Open Mixture-of-Experts Language Models](https://arxiv.org/abs/2409.02060). ICLR, 2025.
35. DeepSeek-AI. [DeepSeek-V2: A Strong, Economical, and Efficient Mixture-of-Experts Language Model](https://arxiv.org/abs/2405.04434). arXiv, 2024.
36. DeepSeek-AI. [DeepSeek-V3 Technical Report](https://arxiv.org/abs/2412.19437). arXiv, 2024.
37. DeepSeek-AI. [DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948). arXiv, 2025.
38. AMD. [Instella-MoE-16B-A3B](https://huggingface.co/amd/Instella-MoE-16B-A3B-SFT). Model card, 2026.
39. Jingyuan Liu et al. [Muon Is Scalable for LLM Training](https://arxiv.org/abs/2502.16982). arXiv, 2025.
40. Kimi Team. [Kimi Linear: An Expressive, Efficient Attention Architecture](https://arxiv.org/abs/2510.26692). arXiv, 2025.
41. inclusionAI. [Ling-mini-2.0](https://huggingface.co/inclusionAI/Ling-mini-2.0). Model card, 2025.
42. OpenAI. [gpt-oss-120b & gpt-oss-20b Model Card](https://arxiv.org/abs/2508.10925). arXiv, 2025.
43. Thinking Machines Lab. [Inkling-2-Mini](https://huggingface.co/thinkingmachines/Inkling-2-Mini). Model card, 2026.
44. Qwen Team. [Qwen3 Technical Report](https://arxiv.org/abs/2505.09388). arXiv, 2025.
45. Qwen Team. [Qwen3-Next-80B-A3B-Instruct](https://huggingface.co/Qwen/Qwen3-Next-80B-A3B-Instruct). Model card, 2025.
46. GLM-4.5 Team. [GLM-4.5: Agentic, Reasoning, and Coding (ARC) Foundation Models](https://arxiv.org/abs/2508.06471). arXiv, 2025.
47. Xiaomi MiMo Team. [MiMo-V2.6-Flash](https://huggingface.co/XiaomiMiMo/MiMo-V2.6-Flash-RL). Model card, 2026.
48. Albert Q. Jiang et al. [Mixtral of Experts](https://arxiv.org/abs/2401.04088). arXiv, 2024.
49. Rui Kong et al. [SwapMoE: Serving Off-the-Shelf MoE-Based Large Language Models with Tunable Memory Budget](https://arxiv.org/abs/2308.15030). ACL, 2024.
50. Yujie Zhang et al. [SAEM: Stage-Aware Expert Management for Memory-Efficient MoE Inference in Chain-of-Thought Reasoning](https://arxiv.org/abs/2608.21614). DAC, 2026.
51. Fuzhao Xue et al. [OpenMoE: An Early Effort on Open Mixture-of-Experts Language Models](https://arxiv.org/abs/2402.01739). ICML, 2024.
52. Laszlo A. Belady. [A Study of Replacement Algorithms for a Virtual-Storage Computer](https://doi.org/10.1147/sj.52.0078). IBM Systems Journal, 1966.
53. Keisuke Kamahori et al. [Fiddler: CPU-GPU Orchestration for Fast Inference of Mixture-of-Experts Models](https://arxiv.org/abs/2402.07033). ICLR, 2025.
54. Kwanhee Kyung et al. [SSD Offloading for LLM Mixture-of-Experts Weights Considered Harmful in Energy Efficiency](https://arxiv.org/abs/2508.06978). IEEE Computer Architecture Letters, 2025.
55. Xudong Lu et al. [Not All Experts Are Equal: Efficient Expert Pruning and Skipping for Mixture-of-Experts Large Language Models](https://arxiv.org/abs/2402.14800). ACL, 2024.
56. Jinghan Yao et al. [Exploiting Inter-Layer Expert Affinity for Accelerating Mixture-of-Experts Model Inference](https://arxiv.org/abs/2401.08383). arXiv, 2024.
57. Ali Kayyam. [Sticky Routing: Training MoE Models for Memory-Efficient Inference](https://arxiv.org/abs/2607.08780). arXiv, 2026.
58. Thodoris Lykouris and Sergei Vassilvitskii. [Competitive Caching with Machine Learned Advice](https://arxiv.org/abs/1802.05399). ICML, 2018.
59. Spyros Angelopoulos et al. [Cache Management for Mixture-of-Experts LLMs](https://arxiv.org/abs/2509.02408). Euro-Par, 2025.
60. Byeongju Kim et al. [CECAR: Cache & Expert Co-Aware Routing Accelerates On-Device Inference of MoE LLMs](https://arxiv.org/abs/2611.20119). NeurIPS, 2026.
61. Duc Hoang et al. [SpecMD: A Comprehensive Study on Speculative Expert Prefetching](https://arxiv.org/abs/2602.03921). ICML, 2026.

