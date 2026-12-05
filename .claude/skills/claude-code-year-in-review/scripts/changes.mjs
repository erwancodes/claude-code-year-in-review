// File extensions are mapped to public display names. File paths never enter the poster.
const languageGroups = {
  Python: 'py pyw pyx pxd pyi', TypeScript: 'ts tsx mts cts', JavaScript: 'js jsx mjs cjs',
  Rust: 'rs', Go: 'go', C: 'c', 'C++': 'cpp cc cxx hpp hh hxx inl ipp', 'C / C++': 'h',
  'C#': 'cs csx', Java: 'java', Kotlin: 'kt kts', Swift: 'swift', Dart: 'dart',
  'Objective-C': 'm mm', Ruby: 'rb rake', PHP: 'php phtml', HTML: 'html htm xhtml',
  CSS: 'css scss sass less', Vue: 'vue', Svelte: 'svelte', Astro: 'astro', SQL: 'sql',
  Shell: 'sh bash zsh fish', PowerShell: 'ps1 psm1 psd1', Batch: 'bat cmd',
  Lua: 'lua luau', R: 'r', Scala: 'scala', Julia: 'jl', Elixir: 'ex exs',
  Clojure: 'clj cljc cljs', Erlang: 'erl hrl', 'F#': 'fs fsx', Haskell: 'hs',
  OCaml: 'ml mli', GDScript: 'gd gdshader', Shaders: 'glsl hlsl vert frag wgsl shader',
  Zig: 'zig', Solidity: 'sol', Perl: 'pl pm', Groovy: 'groovy gradle',
  Assembly: 'asm s', Protobuf: 'proto', CMake: 'cmake', 'Visual Basic': 'vb vbs',
  Verilog: 'v sv svh', VHDL: 'vhd vhdl', Lisp: 'lisp el', Fortran: 'f f90',
};
const languages = new Map(Object.entries(languageGroups).flatMap(([name, extensions]) =>
  extensions.split(' ').map(ext => [ext, name])));
const excluded = /(^|\/)(node_modules|vendor|dist|target|build|__pycache__|\.git|\.next|\.venv|venv|site-packages|third_?party|generated|coverage|\.cache)(\/|$)/;
const generated = /\.(min|generated|designer|pb|g)\.|_pb2(_grpc)?\.py$/;

function languageOf(filename) {
  const path = String(filename ?? '').replaceAll('\\', '/').toLowerCase();
  const file = path.split('/').pop();
  if (excluded.test(path) || generated.test(file)) return;
  if (file === 'dockerfile' || file.startsWith('dockerfile.')) return 'Dockerfile';
  if (file === 'makefile' || file === 'gnumakefile') return 'Make';
  if (file === 'cmakelists.txt') return 'CMake';
  return file.includes('.') ? languages.get(file.split('.').pop()) : undefined;
}

function countChange(path, kind, text) {
  const language = languageOf(path);
  if (!language || typeof text !== 'string' || !text) return;
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.at(-1) === '') lines.pop();
  let added = 0;
  let removed = 0;
  if (kind === 'add') added = lines.length;
  if (kind === 'delete') removed = lines.length;
  if (kind === 'update') {
    // Metadata such as +++ and --- outside a unified diff hunk isn't code.
    let inHunk = false;
    for (const line of lines) {
      if (line.startsWith('@@')) inHunk = true;
      else if (inHunk && line.startsWith('+')) added++;
      else if (inHunk && line.startsWith('-')) removed++;
    }
  }
  if (added || removed) return { language, added, removed };
}

// Edit, MultiEdit and Write results carry the file path and a structured diff.
// A new file has an empty diff and its whole content.
export function editChanges(result) {
  if (!result || typeof result !== 'object' || typeof result.filePath !== 'string') return [];
  const hunks = Array.isArray(result.structuredPatch) ? result.structuredPatch : [];
  if (hunks.length) {
    const lines = hunks.flatMap(hunk => Array.isArray(hunk?.lines) ? hunk.lines : []);
    const change = countChange(result.filePath, 'update', '@@\n' + lines.join('\n'));
    return change ? [change] : [];
  }
  if (result.type === 'create' && !result.originalFile) {
    const change = countChange(result.filePath, 'add', result.content);
    return change ? [change] : [];
  }
  return [];
}
