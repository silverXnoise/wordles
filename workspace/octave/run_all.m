% RUN_ALL  Run every preset analysis and save the figures (about 3 minutes).
%   cd workspace/octave; run_all
here = fileparts(mfilename('fullpath'));
addpath(here);
W = wordle_load();
fprintf('%d answers (%d in the original schedule), %d other accepted guesses.\n', W.nA, W.scheduled, numel(W.guesses));
M = wordle_full_matrix(W);
explore_letters
explore_galaxy_traps
explore_openers
explore_information
explore_strategies
fprintf('\nDone. Figures are in %s\n', fullfile(here, 'figures'));
