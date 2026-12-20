function M = wordle_full_matrix(W)
  % WORDLE_FULL_MATRIX  Pattern matrix of every accepted word against every answer.
  %   M = wordle_full_matrix(W)   (W from wordle_load)
  % Rows follow W.words (answers first), columns W.answers. The first run
  % takes a minute or two; the result is cached in workspace/octave/cache.
  cache_dir = fullfile(fileparts(mfilename('fullpath')), 'cache');
  if ~exist(cache_dir, 'dir'), mkdir(cache_dir); end
  f = fullfile(cache_dir, sprintf('all_vs_answers_%d_%d.mat', W.nW, W.nA));
  if exist(f, 'file')
    s = load(f);
    if isequal(size(s.M), [W.nW, W.nA]) && isequal(s.words_hash, words_hash(W))
      M = s.M;
      return
    end
  end
  fprintf('Building the %d x %d pattern matrix (cached afterwards)...\n', W.nW, W.nA);
  t = tic;
  M = wordle_pattern_matrix(W.codes, W.codes(1:W.nA, :));
  fprintf('  done in %.0f s\n', toc(t));
  words_hash = words_hash(W); %#ok<NASGU>
  save(f, 'M', 'words_hash', '-v7');
end

function h = words_hash(W)
  % A cheap fingerprint of the lists, so a changed list rebuilds the cache.
  c = double(W.codes);
  h = [W.nA, W.nW, sum(c(:) .* (1:numel(c))') ];
end
