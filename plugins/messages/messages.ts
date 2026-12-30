import { messagesPlugin } from "./plugin.ts";

export const messages = messagesPlugin.messages({
	en: {
		finding: "Finding sessions",
		found: "Found sessions",
		sending: "Messaging a session",
		sent: "Messaged a session",
		reading: "Reading a session's answers",
		read: "Read a session's answers",
	},
	ko: {
		finding: "세션 찾는 중",
		found: "세션 찾음",
		sending: "다른 세션과 메시지 주고받는 중",
		sent: "다른 세션과 메시지 주고받음",
		reading: "다른 세션의 답변 읽는 중",
		read: "다른 세션의 답변 읽음",
	},
});
