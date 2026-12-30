# Hindsight

Pi Roam 세션에서 [Hindsight](https://hindsight.ai) 프로젝트 메모리를 씁니다. 이 머신에 설치된 Hindsight를 그대로 쓰므로, 터미널의 pi와 메모리와 설정을 함께 씁니다.

## 하는 일

- **기억 알려 주기:** 메시지를 보내면 프로젝트 메모리에서 관련된 내용을 찾아 에이전트에게 알려 줍니다.
- **저장:** 에이전트의 작업이 끝날 때마다 대화를 메모리에 저장합니다. 주 대화만 저장하고 서브에이전트의 대화는 저장하지 않습니다.
- **도구:** 에이전트가 `hindsight_search_pages`, `hindsight_reflect` 같은 Hindsight 도구를 씁니다.

메모리는 프로젝트마다 따로입니다. 저장소 이름으로 정해지며 worktree는 같은 메모리를 씁니다.

## 준비

Hindsight 코딩 에이전트 플러그인이 필요합니다. pi에서 이미 쓰고 있다면 따로 할 일이 없습니다.

```sh
npx @vectorize-io/hindsight-coding-agents install pi
```

서버 주소, 토큰, 프로젝트별 설정은 `~/.hindsight/coding-agent.json`에서 정합니다. 바꾼 설정은 세션의 작업 프로세스가 다시 시작된 뒤 적용됩니다. 설정의 **Hindsight**에서 서버 연결 상태를 볼 수 있습니다.

## 끄기

프로젝트나 세션의 설정에서 **Hindsight**를 **여기서 비활성화**하면, 그곳과 그 아래 세션은 메모리를 읽거나 저장하지 않습니다. 저장은 대화 전체를 보내는 방식이라, 세션에서 껐다가 다시 켜면 꺼 둔 동안의 대화도 저장됩니다.

## 알아둘 점

- 프로젝트 폴더가 없는 세션(전역에서 시작한 세션)과 다른 머신에서 작업하는 세션에는 적용되지 않습니다.
- 처음 여는 프로젝트에서는 Hindsight가 커밋 기록을 읽고 `pi`로 코드베이스를 조사합니다. 이때 모델 사용량이 듭니다. `codebaseSurvey: false`로 끌 수 있습니다.
- 기록은 `~/.hindsight/coding-agents-logs/`에 남습니다. 에이전트에게 `hindsight_diagnose`를 실행해 달라고 하면 어떤 메모리를 쓰는지 볼 수 있습니다.

## 동작 방식

`worker.ts`가 세션마다 `host.mjs`를 별도 프로세스로 띄우고, 그 안에서 Hindsight의 pi 확장(`~/.hindsight/coding-agents/dist/pi.js`)을 실행합니다. 메모리 선택, 검색, 저장은 모두 Hindsight가 하므로 Hindsight를 업데이트하면 그대로 따라갑니다. 기억은 시스템 프롬프트의 `hindsight` 섹션으로 전달합니다. 다른 파일을 쓰려면 `HINDSIGHT_PI_RUNTIME`에 경로를 적습니다.
