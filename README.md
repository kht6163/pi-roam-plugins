# pi-roam-plugins

[Pi Roam](https://pi.dev/roam) 플러그인 모음입니다. `plugins/` 아래 폴더 하나가 플러그인 하나입니다.

| 플러그인 | 하는 일 |
| --- | --- |
| [Early compaction](plugins/compaction/README.md) (`kht6163.compaction`) | 정한 토큰 수에서 대화를 압축합니다. 모든 모델에 한 번에, 또는 모델마다 따로 정합니다. |
| [VS Code](plugins/vscode/README.md) (`kht6163.vscode`) | 세션의 작업 폴더를 Pi Roam 안에서 VS Code로 엽니다. 설치된 확장을 함께 쓰고, 다른 PC나 휴대폰에서도 됩니다. |
| [Grid tabs](plugins/gridpane/README.md) (`kht6163.gridpane`) | Kurowire 그리드 화면에 세션과 같은 상단 탭과 분할을 붙입니다. Kurowire가 필요합니다. |
| [Skill switches](plugins/skills/README.md) (`kht6163.skills`) | 스킬을 하나씩 켜고 끕니다. |
| [Hindsight](plugins/hindsight/README.md) (`kht6163.hindsight`) | 이 머신에 설치된 Hindsight로 세션이 프로젝트를 기억합니다. 터미널의 pi와 메모리를 함께 씁니다. |
| [MCP manager](plugins/mcp-manager/README.md) (`kht6163.mcp`) | MCP 서버를 환경변수, 베어러 토큰, 헤더와 함께 화면에서 추가합니다. OAuth 로그인과 Figma 데스크톱 앱도 됩니다. |
| [Worktree sessions](plugins/worktrees/README.md) (`kht6163.worktrees`) | 버튼으로 세션을 git 워크트리에서 시작합니다. 여러 세션의 변경이 섞이지 않고, 끝나면 버튼으로 합칩니다. |
| [Session messages](plugins/messages/README.md) (`kht6163.messages`) | 에이전트가 다른 세션을 이름이나 프로젝트로 찾아 메시지를 보내고 답을 받습니다. |
| [Global AGENTS.md](plugins/agents-md/README.md) (`kht6163.agentsmd`) | 모든 세션이 받는 전역 `AGENTS.md`를 설정 화면에서 보고 고칩니다. |
| [Computer use](plugins/computer/README.md) (`kht6163.computer`) | 에이전트가 Cua Driver로 이 컴퓨터의 앱과 브라우저를 백그라운드에서 씁니다. |
| [Questions](plugins/ask/README.md) (`kht6163.ask`) | 에이전트가 선택지와 설명이 있는 질문을 한 번에 여러 개 묻고 답을 기다립니다. |
| [Advisor](plugins/advisor/README.md) (`kht6163.advisor`) | 에이전트가 고친 것을 작업이 끝나기 전에 다른 모델이 한 번 검토합니다. 처음에는 꺼져 있습니다. |
| [Code intelligence](plugins/lsp/README.md) (`kht6163.lsp`) | 에이전트가 언어 서버로 고친 파일의 오류를 바로 알고, 정의와 쓰인 곳을 찾고, 이름을 한 번에 바꿉니다. |

## 설치

Pi Roam 1.12 이상이 필요합니다.

1. Pi Roam에서 **플러그인 → 플러그인 추가**(영어: **Plugins → Add plugin**)를 엽니다.
2. 아래 주소를 붙여 넣습니다.

   ```text
   git:github.com/kht6163/pi-roam-plugins
   ```

터미널에서는 이렇게 설치합니다.

```sh
pi-roam plugin install git:github.com/kht6163/pi-roam-plugins
```

저장소의 플러그인이 모두 설치됩니다. 쓰지 않는 것은 플러그인 화면에서 끌 수 있습니다.

특정 버전에 고정하려면 주소 뒤에 태그를 붙입니다.

```text
git:github.com/kht6163/pi-roam-plugins@v0.24.0
```

> [!NOTE]
> Pi Roam 플러그인의 서버 코드는 Pi의 데이터에 접근할 수 있습니다. 설치하기 전에 코드를 확인하세요.

### 폴더로 설치

코드를 고치면서 쓰려면 저장소를 받은 뒤 폴더의 전체 경로를 추가합니다. 고친 내용은 플러그인 화면에서 **적용**을 누르면 반영됩니다.

```sh
git clone https://github.com/kht6163/pi-roam-plugins.git
pi-roam plugin install "$PWD/pi-roam-plugins"
```

## 개발

Node.js 26.15.1 이상이 필요합니다.

```sh
npm install --ignore-scripts
npm install --ignore-scripts --legacy-peer-deps --prefix plugins/mcp-manager
npm run format
npm run check
npm test
npm run test:page
```

새 플러그인은 `plugins/<이름>/`에 `plugin.json`, `plugin.ts`, `README.md`와 함께 추가합니다. Pi Roam이 올라가면 `package.json`의 `@earendil-works/pi-roam` 버전을 올리고 위 명령을 다시 돌려 호환되는지 확인합니다.

## 라이선스

[MIT](LICENSE)
