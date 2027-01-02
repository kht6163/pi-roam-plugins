# Code intelligence

에이전트가 편집기처럼 코드를 이해하게 합니다. 언어 서버(LSP)를 쓰며, 모델을 따로 부르지 않습니다.

## 하는 일

- **고친 뒤 오류 알리기**: 에이전트가 파일을 고치면 그 파일의 오류를 수정 결과와 함께 바로 알려 줍니다. 빌드를 돌리기 전에 고칠 수 있습니다. 같은 오류는 한 번만 알립니다.
- **찾기**: 이름이 정의된 곳, 쓰인 모든 곳, 파일이나 프로젝트의 함수와 클래스를 찾습니다. 글자가 같은 다른 이름은 섞이지 않습니다.
- **이름 바꾸기**: 이름을 쓰는 모든 파일에서 한 번에 바꿉니다.
- **지침 보내기**: 켜진 곳에서는 이 도구를 언제 쓸지 알려 주는 짧은 지침을 전역 `AGENTS.md`와 함께 에이전트에게 보냅니다. `AGENTS.md` 파일은 고치지 않으며, 비활성화한 곳에는 보내지 않습니다.

에이전트가 알아서 씁니다. 오류 알리기는 전역 설정의 **Code intelligence**에서 끌 수 있습니다. 한 프로젝트나 세션에서만 모두 끄려면 그곳의 설정에서 비활성화합니다.

## 언어

언어 서버는 이 순서로 찾습니다.

1. 프로젝트에 설치된 것
2. Pi가 전용 폴더에 설치한 것
3. 컴퓨터에 이미 있는 것(`PATH`)

아무것도 없으면 에이전트가 그 언어의 파일을 처음 고치거나 찾을 때 세션이 일하는 컴퓨터에 설치합니다.

| 언어 | 설치하는 서버 | 받는 곳 | 필요한 것 | 크기 |
| --- | --- | --- | --- | --- |
| TypeScript, JavaScript | `typescript-language-server` | npm | npm | 27MB |
| Python | `pyright` | npm | npm | 36MB |
| PHP | `intelephense` | npm | npm | 146MB |
| Svelte | `svelte-language-server` | npm | npm | 58MB |
| Go | `gopls` | Go 모듈 | go | 44MB |
| Ruby | `ruby-lsp` | RubyGems | Ruby 3 이상 | 24MB |
| Rust | `rust-analyzer` | GitHub | | 39MB |
| C, C++ | `clangd` | GitHub | | 393MB |
| Lua | `lua-language-server` | GitHub | | 22MB |
| Zig | `zls`(설치된 Zig 버전에 맞는 것) | GitHub, zigtools.org | | 4MB |
| Java | `jdtls`와 실행용 Java 25 | Eclipse, Adoptium | | 245MB |
| Kotlin | `kotlin-lsp` | JetBrains | | 1.2GB |
| Dart | Dart SDK | Google | | 688MB |
| Swift | 설치하지 않습니다. `sourcekit-lsp`는 Swift와 함께 설치됩니다. | | | |

크기는 macOS(Apple Silicon)에서 쟀습니다. 이미 있는 것은 다음 서버도 씁니다: 프로젝트의 TypeScript 7 이상, `basedpyright`, `ty`, `pylsp`, `phpactor`, `solargraph`, `kotlin-language-server`.

## 설치와 관리

- 모두 `~/.local/share/pi-language-servers`에 언어별, 버전별로 둡니다. 컴퓨터의 다른 프로그램, 전역 npm 패키지, Homebrew는 바뀌지 않습니다.
- 배포 파일은 만든 곳이 공개한 체크섬과 같을 때만 설치합니다.
- 쓰는 동안 하루에 한 번 새 버전을 확인해 뒤에서 설치하고, 다음에 서버가 켜질 때부터 씁니다. 바로 전 버전은 남겨 둡니다.
- 전역 설정의 **Code intelligence**에서 이 컴퓨터의 서버를 설치, 업데이트, 삭제할 수 있습니다. Pi 소유자에게만 보입니다. 원격 컴퓨터의 서버는 이 화면에 나오지 않지만, 설치와 업데이트는 똑같이 됩니다.
- 삭제해도 에이전트가 다시 필요로 하면 설치합니다. 원하지 않으면 **알아서 설치하고 업데이트하기**를 끕니다.
- 설치에 실패하면 에이전트가 이유를 알려 줍니다.

표의 서버는 모두 macOS에서 설치해 실제로 오류와 쓰인 곳을 찾는 것까지 확인했습니다. Linux(Debian, ARM)에서는 Go와 C, C++을 뺀 나머지가 설치되고 켜지는 것까지 확인했습니다.

## 알아 둘 것

- 언어 서버는 그 언어의 파일을 처음 고치거나 찾을 때 세션마다 켜지고, 5분 동안 쓰지 않으면 꺼집니다. 큰 프로젝트에서는 메모리를 많이 쓸 수 있습니다.
- 오류는 길어도 10초까지만 기다립니다. 언어 서버가 프로젝트를 아직 읽는 중이면 알리지 않고 넘어갑니다.
- 명령으로 고친 파일은 언어 서버가 이미 열어 본 것만 확인합니다.
- C, C++은 `compile_commands.json`, `compile_flags.txt`, `.clangd` 중 하나가 있어야 합니다. 없으면 있지도 않은 오류를 알리기 때문입니다.
- 프로젝트에 설치된 언어 서버는 프로젝트의 코드로 실행됩니다.
- Java와 Kotlin 서버는 프로젝트를 읽으면서 `target`, `.gradle`, `build` 폴더를 만들 수 있습니다.
- Ruby 서버는 프로젝트의 gem과 따로 실행되어, 프로젝트의 RuboCop 검사는 알려 주지 않습니다.
- Linux에서 C, C++ 서버는 x64에만 설치할 수 있습니다. Alpine에서는 TypeScript, Python, PHP, Svelte, Zig만 확인했고, Kotlin, Dart, Lua, C, C++은 설치할 수 없습니다.
- Windows 컴퓨터에서는 쓸 수 없습니다.
