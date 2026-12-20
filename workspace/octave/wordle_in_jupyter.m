function tf = wordle_in_jupyter()
  % WORDLE_IN_JUPYTER  True when running inside a Jupyter kernel.
  tf = ~isempty(getenv('JPY_PARENT_PID'));
end
