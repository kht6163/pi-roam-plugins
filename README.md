# pi-roam-plugins

[Pi Roam](https://pi.dev/roam) 플러그인 모음입니다. `plugins/` 아래 폴더 하나가 플러그인 하나입니다.

| 플러그인 | 하는 일 |
| --- | --- |
| [Early compaction](plugins/compaction/README.md) (`kht6163.compaction`) | 모델의 컨텍스트 창 크기와 상관없이, 정한 토큰 수에서 대화를 압축합니다. |

## 설치

Pi Roam 1.12 이상이 필요합니다. 저장소를 받은 뒤 폴더째 설치합니다.

```sh
git clone https://github.com/kht6163/pi-roam-plugins.git
pi-roam plugin install "$PWD/pi-roam-plugins"
```

Pi Roam의 Plugins 화면에서 폴더 경로를 추가해도 됩니다. 저장소의 플러그인이 모두 설치되며, 쓰지 않는 것은 Plugins 화면에서 끌 수 있습니다.

## 개발

Node.js 26.15.1 이상이 필요합니다.

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

새 플러그인은 `plugins/<이름>/`에 `plugin.json`, `plugin.ts`, `README.md`와 함께 추가합니다. Pi Roam이 올라가면 `package.json`의 `@earendil-works/pi-roam` 버전을 올리고 위 명령을 다시 돌려 호환되는지 확인합니다.

## 라이선스

[MIT](LICENSE)
