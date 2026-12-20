# Analysis workspace

Run the website's analyses and interactive charts yourself, in **Jupyter** (Python) or **GNU Octave** (or MATLAB). Everything here reads the same word lists (`wordles.json`, `nonwordles.json`) and uses the same rules and cost curve as the site, so the numbers match.

| Folder | What's in it |
|---|---|
| `jupyter/` | Five notebooks covering every chapter of the site, the guess tester and the strategy lab, with interactive plotly charts and widgets. Notebook 5 runs the Octave scripts inside Jupyter. |
| `octave/` | Octave/MATLAB functions (`wordle_*.m`) and preset scripts (`explore_*.m`, `guess_tester.m`, `run_all.m`). |

The information-theory methods (bits, entropy, two-step openers, redundancy, luck in bits) are explained in [`docs/entropy.md`](../docs/entropy.md).

## The notebooks

| Notebook | Site chapters | Highlights |
|---|---|---|
| `01_letters_and_words.ipynb` | 1–6 | Letter shares, letter-by-position heatmap, word shapes, plural and past-tense rules, letter pairs, the 3D word galaxy |
| `02_openers_and_information.ipynb` | 7–8 | The entropy paper step by step, every opener plotted, score any opener, Shannon's redundancy, two-step openers, bits per turn and luck, bots against people |
| `03_bot_and_strategy_lab.ipynb` | 10, bot page | A guess tester with bits per guess, a strategy lab that plays every answer, the hardest answers |
| `04_traps_schedule_oddities.ipynb` | 9, 11, 12 | One-letter traps, the original schedule as a calendar, oddities |
| `05_octave_in_jupyter.ipynb` | 7–8 | The Octave scripts with inline plots (Octave kernel) |

Run a notebook top to bottom with **Run > Run All Cells**. Cells with a **Run Interact** button (score an opener, two-step openers, the strategy lab) do their work when you press it. The first notebook to need it builds the pattern matrix (every accepted word against every answer, about 10 seconds) and caches it in `analysis/.cache/`.

## The Octave scripts

Start Octave in `workspace/octave/` (or `addpath` it), then:

```octave
run_all                       % every preset below, saving figures to figures/ (about 5 minutes)
explore_letters               % chapters 1-5
explore_galaxy_traps          % chapters 6, 9, 11
word = 'crane'; explore_openers   % chapter 7 for any word
explore_information           % chapter 8 and the entropy paper, step by step
explore_strategies            % chapter 10: the bot plays every answer (about 1 minute per strategy)
guess_tester                  % play a random answer in the console, with bits per guess
answer = ''; guess_tester     % analyse a game you played: type each guess and its colours
```

The building blocks, for your own questions:

```octave
W = wordle_load();                         % lists, letter codes, word index
M = wordle_full_matrix(W);                 % patterns, every word x every answer (cached in cache/)
p = wordle_score('crane', 'hurry');        % 3; wordle_pattern_str(p) is '-Y---'
cost = wordle_cost_params(W);              % the site's cost curve
S = wordle_scores(M, [], 1:W.nA, cost);    % bits, expected left, groups, worst case, steps for every opener
[h1, h2] = wordle_two_step(M, W.index('salet'), 1:W.nA);
g = wordle_play_all(M, W.nA, W.index('salet'), 'entropy', cost);   % guesses per answer
I = wordle_list_information(W.answers);    % redundancy, bits per letter
```

Strategies for `wordle_best_guess` and `wordle_play_all`: `'steps'` (the site's bot), `'entropy'` (most bits), `'information'` (3Blue1Brown's bits plus chance of being right) and `'expected'` (smallest expected group).

The scripts need Octave 7 or newer (for `jsondecode`) or MATLAB R2016b or newer. Without a screen (Docker, a server) figures are drawn with gnuplot and saved to `figures/`; in the Octave GUI they open in windows as usual.

## Running it with Docker

The repository's `compose.yaml` has two services for the workspace. They use a larger image (about 1 GB more than the site's) with JupyterLab, plotly and Octave. Build it once:

```powershell
docker compose build notebooks
```

Then:

```powershell
docker compose up notebooks      # JupyterLab; open the http://127.0.0.1:8888/lab?token=... link it prints
docker compose run --rm octave   # Octave at the workspace/octave folder; type run_all
```

The repository is mounted into the container, so notebooks you save and figures the scripts write appear in your own folder. JupyterLab only listens on your own computer (127.0.0.1).

## Running it without Docker

- **Jupyter:** Python 3.11+, then from the repository folder `pip install -r analysis/requirements.txt -r workspace/requirements.txt` and `jupyter lab workspace`.
- **Octave:** install [GNU Octave](https://octave.org/download) (Windows, macOS and Linux installers), open it, `cd` to `workspace/octave` and run `run_all`. MATLAB works the same way.
- **Octave inside Jupyter:** install both of the above; `octave_kernel` (in `workspace/requirements.txt`) finds Octave on your PATH. On Windows, set `OCTAVE_EXECUTABLE` to the full path of `octave-cli.exe` if Jupyter can't find it.
