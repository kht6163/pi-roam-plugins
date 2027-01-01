# Code intelligence

에이전트가 편집기처럼 코드를 이해하게 합니다. 설치된 언어 서버(LSP)를 쓰며, 모델 비용은 따로 들지 않습니다.

## 하는 일

- **고친 뒤 오류 알리기**: 에이전트가 파일을 고치면 그 파일의 오류를 수정 결과와 함께 바로 알려 줍니다. 빌드를 돌리기 전에 고칠 수 있습니다. 같은 오류는 한 번만 알립니다.
- **찾기**: 이름이 정의된 곳, 쓰인 모든 곳, 파일이나 프로젝트의 함수와 클래스를 찾습니다. 글자가 같은 다른 이름은 섞이지 않습니다.
- **이름 바꾸기**: 이름을 쓰는 모든 파일에서 한 번에 바꿉니다.

에이전트가 알아서 씁니다. 오류 알리기는 전역 설정의 **Code intelligence**에서 끌 수 있습니다. 한 프로젝트나 세션에서만 모두 끄려면 그곳의 설정에서 비활성화합니다.

## 언어

세션이 일하는 컴퓨터에 언어 서버가 있어야 합니다. 프로젝트에 설치된 것을 먼저 쓰고, 없으면 `PATH`에서 찾습니다. 플러그인이 대신 설치하지는 않습니다.

| 언어 | 언어 서버 | 설치 |
| --- | --- | --- |
| TypeScript, JavaScript | 프로젝트의 TypeScript 7 이상, `typescript-language-server` | `npm install -g typescript-language-server typescript` |
| Python | `basedpyright`, `pyright`, `ty`, `pylsp` | `npm install -g pyright` |
| Rust | `rust-analyzer` | `rustup component add rust-analyzer` |
| Go | `gopls` | `go install golang.org/x/tools/gopls@latest` |
| C, C++ | `clangd` | [clangd](https://clangd.llvm.org/installation) |
| Swift | `sourcekit-lsp` | Xcode 명령줄 도구 |
| Java | `jdtls` | `brew install jdtls` |
| Kotlin | `kotlin-lsp`, `kotlin-language-server` | `brew install JetBrains/utils/kotlin-lsp` |
| Ruby | `ruby-lsp`, `solargraph` | `gem install ruby-lsp` |
| PHP | `intelephense`, `phpactor` | `npm install -g intelephense` |
| Dart | `dart` | [Dart](https://dart.dev/get-dart) |
| Lua | `lua-language-server` | `brew install lua-language-server` |
| Zig | `zls` | `brew install zls` |
| Vue | `vue-language-server` | `npm install -g @vue/language-server` |
| Svelte | `svelteserver` | `npm install -g svelte-language-server` |

TypeScript, Python, Rust, C, Swift는 실제 언어 서버로 확인했습니다. 나머지는 확인하지 못했습니다.

## 알아 둘 것

- 언어 서버는 그 언어의 파일을 처음 고치거나 찾을 때 세션마다 켜지고, 5분 동안 쓰지 않으면 꺼집니다. 큰 프로젝트에서는 메모리를 많이 쓸 수 있습니다.
- 오류는 길어도 10초까지만 기다립니다. 언어 서버가 프로젝트를 아직 읽는 중이면 알리지 않고 넘어갑니다.
- 명령으로 고친 파일은 언어 서버가 이미 열어 본 것만 확인합니다.
- C, C++은 `compile_commands.json`, `compile_flags.txt`, `.clangd` 중 하나가 있어야 합니다. 없으면 있지도 않은 오류를 알리기 때문입니다.
- 프로젝트에 설치된 언어 서버는 프로젝트의 코드로 실행됩니다.
- Windows 컴퓨터에서는 쓸 수 없습니다.
