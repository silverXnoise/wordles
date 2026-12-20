function W = wordle_load(root)
  % WORDLE_LOAD  Load the Wordle word lists from the repository.
  %   W = wordle_load()      finds the repository from this file's location
  %   W = wordle_load(root)  uses the given repository folder
  %
  % Fields of W:
  %   answers, guesses, words  cell arrays of strings (answers first in words)
  %   nA, nW                   number of answers / of all accepted words
  %   codes                    nW x 5 uint8 letter codes, a = 1 ... z = 26
  %   scheduled                answers on the original list (the first part of wordles.json)
  %   history                  1 x n cell of the answers played as Wordle #0, #1, ... (history.json)
  %   root                     the repository folder
  %
  % The lists are wordles.json (answers) and nonwordles.json (other accepted
  % guesses). Needs Octave 7+ or MATLAB R2016b+ for jsondecode.
  if nargin < 1 || isempty(root)
    here = fileparts(mfilename('fullpath'));
    root = fileparts(fileparts(here));
  end
  W.root = root;
  W.answers = jsondecode(fileread(fullfile(root, 'wordles.json')));
  W.guesses = jsondecode(fileread(fullfile(root, 'nonwordles.json')));
  W.answers = W.answers(:)';
  W.guesses = W.guesses(:)';
  W.words = [W.answers, W.guesses];
  W.nA = numel(W.answers);
  W.nW = numel(W.words);
  W.codes = uint8(cell2mat(W.words') - 'a' + 1);
  W.scheduled = min(2309, W.nA);  % ORIGINAL_SCHEDULE in analysis/wordle.py
  W.history = {};
  hf = fullfile(root, 'history.json');
  if exist(hf, 'file')
    tok = regexp(fileread(hf), '"\d{4}-\d{2}-\d{2}":"([a-z]{5})"', 'tokens');
    W.history = cellfun(@(t) t{1}, tok, 'UniformOutput', false);  % in date order, as in the file
  end
  W.index = containers.Map(W.words, num2cell(1:W.nW));
end
