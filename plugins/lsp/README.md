# Code intelligence

에이전트가 편집기처럼 코드를 이해하게 합니다. 설치된 언어 서버(LSP)를 쓰며, 모델 비용은 따로 들지 않습니다.

## 하는 일

- **고친 뒤 오류 알리기**: 에이전트가 파일을 고치면 그 파일의 오류를 수정 결과와 함께 바로 알려 줍니다. 빌드를 돌리기 전에 고칠 수 있습니다. 같은 오류는 한 번만 알립니다.
- **찾기**: 이름이 정의된 곳, 쓰인 모든 곳, 파일이나 프로젝트의 함수와 클래스를 찾습니다. 글자가 같은 다른 이름은 섞이지 않습니다.
- **이름 바꾸기**: 이름을 쓰는 모든 파일에서 한 번에 바꿉니다.

에이전트가 알아서 씁니다. 오류 알리기는 전역 설정의 **Code intelligence**에서 끌 수 있습니다. 한 프로젝트나 세션에서만 모두 끄려면 그곳의 설정에서 비활성화합니다.

## 언어

세션이 일하는 컴퓨터에서 프로젝트에 설치된 언어 서버를 먼저 찾고, 다음으로 `PATH`에서 찾습니다. 둘 다 없으면 에이전트가 그 언어의 파일을 처음 고치거나 찾을 때 자동으로 설치합니다.

| 언어 | 언어 서버 | 자동 설치 |
| --- | --- | --- |
| TypeScript, JavaScript | 프로젝트의 TypeScript 7 이상, `typescript-language-server` | npm |
| Python | `basedpyright`, `pyright`, `ty`, `pylsp` | npm (`pyright`) |
| Svelte | `svelteserver` | npm |
| PHP | `intelephense`, `phpactor` | npm (`intelephense`) |
| Go | `gopls` | go |
| Rust | `rust-analyzer` | rustup |
| Java | `jdtls` | Homebrew |
| Kotlin | `kotlin-lsp`, `kotlin-language-server` | Homebrew (`kotlin-lsp`) |
| Lua | `lua-language-server` | Homebrew |
| Zig | `zls` | Homebrew |
| C, C++ | `clangd` | 직접 설치: [clangd](https://clangd.llvm.org/installation) |
| Swift | `sourcekit-lsp` | 직접 설치: Xcode 명령줄 도구 |
| Ruby | `ruby-lsp`, `solargraph` | 직접 설치: `gem install ruby-lsp` |
| Dart | `dart` | 직접 설치: [Dart](https://dart.dev/get-dart) |

- npm과 go로 받은 것은 `~/.local/share/pi-language-servers`에 따로 둡니다. 전역 npm 패키지는 바뀌지 않습니다. 새로 받으려면 그 폴더를 지웁니다. 15분쯤 뒤부터 다시 필요할 때 설치합니다.
- Homebrew와 rustup은 원래 쓰던 곳에 설치합니다. 필요한 프로그램도 함께 설치될 수 있습니다(예: Java는 `openjdk`).
- 설치할 도구(npm 등)가 없거나 설치에 실패하면 에이전트가 이유를 알려 줍니다.
- 자동 설치는 전역 설정의 **Code intelligence**에서 **없으면 설치하기**를 끄면 하지 않습니다.

TypeScript, Python, Svelte, PHP, Go, Rust는 자동 설치까지, C와 Swift는 설치된 서버로 확인했습니다. 나머지는 확인하지 못했습니다.

## 알아 둘 것

- 언어 서버는 그 언어의 파일을 처음 고치거나 찾을 때 세션마다 켜지고, 5분 동안 쓰지 않으면 꺼집니다. 큰 프로젝트에서는 메모리를 많이 쓸 수 있습니다.
- 오류는 길어도 10초까지만 기다립니다. 언어 서버가 프로젝트를 아직 읽는 중이면 알리지 않고 넘어갑니다.
- 명령으로 고친 파일은 언어 서버가 이미 열어 본 것만 확인합니다.
- C, C++은 `compile_commands.json`, `compile_flags.txt`, `.clangd` 중 하나가 있어야 합니다. 없으면 있지도 않은 오류를 알리기 때문입니다.
- 프로젝트에 설치된 언어 서버는 프로젝트의 코드로 실행됩니다.
- Windows 컴퓨터에서는 쓸 수 없습니다.
