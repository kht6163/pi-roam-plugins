# Hindsight

Pi Roam 세션에서 [Hindsight](https://hindsight.ai) 프로젝트 메모리를 씁니다. 이 머신에 설치된 Hindsight를 그대로 쓰므로, 터미널의 pi와 메모리와 설정을 함께 씁니다.

## 하는 일

- **기억 알려 주기:** 메시지를 보내면 프로젝트 메모리에서 관련된 내용을 찾아 에이전트에게 알려 줍니다.
- **저장:** 에이전트의 작업이 끝날 때마다 대화를 메모리에 저장합니다. 주 대화만 저장하고 서브에이전트의 대화는 저장하지 않습니다.
- **도구:** 에이전트가 `hindsight_search_pages`, `hindsight_reflect` 같은 Hindsight 도구를 씁니다.

메모리(bank)는 프로젝트마다 따로입니다. 이름은 `coding-agent::<저장소 폴더 이름>`이며 worktree는 원래 저장소의 메모리를 씁니다. `~/.hindsight/coding-agent.json`의 `mapPathToBank`, `bankId`, `bankIdTemplate` 순으로 바꿀 수 있습니다.

## 준비

Hindsight 코딩 에이전트 플러그인이 필요합니다. pi에서 이미 쓰고 있다면 따로 할 일이 없습니다.

```sh
npx @vectorize-io/hindsight-coding-agents install pi
```

## 연결

설정의 **Hindsight**에서 메모리 위치를 고르고 **연결**을 누릅니다. Pi의 소유자만 볼 수 있습니다.

| 메모리 위치 | 입력할 것 |
|---|---|
| Hindsight Cloud (공식) | API 키 |
| 직접 운영하는 서버 | 주소. 서버가 요구하면 API 키도 |

- 서버가 받아 준 연결만 저장합니다. 실패하면 이유를 보여 주고 아무것도 바꾸지 않습니다.
- `~/.hindsight/coding-agent.json`에 저장하므로 **이 머신에서 Hindsight를 쓰는 모든 코딩 에이전트**에 적용됩니다. 파일은 내 계정만 읽을 수 있게 저장하고, 저장한 키는 화면에 다시 보내지 않습니다.
- 다른 서버로 바꾸면 이전 서버의 `apiToken`, `apiTokenEnv`, `apiHeaders`, `apiHeadersCommand`는 지웁니다. 이전 서버의 키가 새 서버로 가지 않게 하기 위해서입니다. `harnesses.pi`에 따로 적은 서버도 지웁니다. 나머지 설정은 그대로 둡니다.
- 바꾼 연결과 직접 고친 설정은 열려 있는 세션에도 다음 메시지부터 적용됩니다.
- 이 머신의 데몬으로 쓰려면 `install pi --server daemon`으로 설정합니다.

## 끄기

프로젝트나 세션의 설정에서 **Hindsight**를 **여기서 비활성화**하면, 그곳과 그 아래 세션은 메모리를 읽거나 저장하지 않습니다. 저장은 대화 전체를 보내는 방식이라, 세션에서 껐다가 다시 켜면 꺼 둔 동안의 대화도 저장됩니다.

## 알아둘 점

- 프로젝트 폴더가 없는 세션(전역에서 시작한 세션)과 다른 머신에서 작업하는 세션에는 적용되지 않습니다.
- 세션을 열면 Hindsight가 새 커밋 기록을 메모리에 넣고 서버가 페이지를 정리합니다. 그동안 `hindsight_sync_status`는 `synced: false`이며, 기억을 찾고 저장하는 데는 지장이 없습니다. 이 정리에는 서버에 설정한 모델이 쓰입니다.
- 기록은 `~/.hindsight/coding-agents-logs/`에 남습니다. 에이전트에게 `hindsight_diagnose`를 실행해 달라고 하면 어떤 메모리를 쓰는지 볼 수 있습니다.

## 동작 방식

[공식 문서](https://hindsight.ai/oss/sdks/integrations/coding-agents)의 pi 연동을 그대로 따릅니다. 다른 에이전트의 hook과는 이렇게 대응합니다.

| 때 | hook 방식 에이전트 | pi 확장 | 여기서 |
|---|---|---|---|
| 세션 시작 | `SessionStart` | 확장을 불러올 때 | 세션의 첫 요청 전. 안내는 대화에 표시 |
| 메시지를 보낼 때 | `UserPromptSubmit` | `before_agent_start` | 요청 전에 기억을 찾아 전달 |
| 대화를 압축한 뒤 | 에이전트마다 다름 | `session_compact` | 다음 메시지에서 기억을 처음부터 다시 전달 |
| 작업이 끝났을 때 | `Stop` | `agent_end`, `session_shutdown` | 대화를 저장하고 끝날 때까지 기다림 |

도구는 MCP 없이 확장이 등록한 것을 그대로 씁니다.

`worker.ts`가 세션마다 `host.mjs`를 별도 프로세스로 띄우고, 그 안에서 Hindsight의 pi 확장(`~/.hindsight/coding-agents/dist/pi.js`)을 실행합니다. 메모리 선택, 검색, 저장은 모두 Hindsight가 하므로 Hindsight를 업데이트하면 그대로 따라갑니다. 기억은 시스템 프롬프트의 `hindsight` 섹션으로 전달합니다. 다른 파일을 쓰려면 `HINDSIGHT_PI_RUNTIME`에 경로를 적습니다.
