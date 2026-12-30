import assert from "node:assert/strict";
import { it } from "node:test";
import type { Ready } from "../contract.ts";
import { baseFor, framable, linkTo, originOf } from "../links.ts";

const ready: Ready = {
	kind: "ready",
	token: "t",
	local: "http://127.0.0.1:1",
	remote: "https://f.example",
	problem: null,
};
const OWN = "https://mac.tail.ts.net:8443";

it("takes the port on this device and the forward elsewhere", () => {
	for (const here of ["127.0.0.1", "[::1]", "pi.localhost"])
		assert.equal(baseFor(here, ready, OWN), "http://127.0.0.1:1");
	assert.equal(baseFor("localhost", ready, OWN), "http://localhost:1");
	assert.equal(baseFor("pi.radius.example", ready, ""), "https://f.example");
	assert.equal(baseFor("pi.radius.example", ready, OWN), "https://f.example");
});

it("takes the owner's address on their own network, and where nothing is forwarded", () => {
	assert.equal(baseFor("mac.tail.ts.net", ready, OWN), OWN);
	assert.equal(baseFor("elsewhere.example", { ...ready, remote: null }, OWN), OWN);
	assert.equal(baseFor("elsewhere.example", { ...ready, remote: null }, ""), undefined);
});

it("shows VS Code inside a page of its own host name alone", () => {
	for (const here of ["localhost", "127.0.0.1", "mac.tail.ts.net"])
		assert.equal(framable(here, baseFor(here, ready, OWN)!), true);
	for (const here of ["pi.localhost", "pi.radius.example"])
		assert.equal(framable(here, baseFor(here, ready, OWN)!), false);
});

it("puts the token and the whole folder into the link", () => {
	const url = new URL(linkTo("https://f.example", "a b", "/한글 폴더/a&b#c"));
	assert.equal(url.origin, "https://f.example");
	assert.equal(url.searchParams.get("tkn"), "a b");
	assert.equal(url.searchParams.get("folder"), "/한글 폴더/a&b#c");
	assert.equal(new URL(linkTo("https://f.example", "t")).searchParams.has("folder"), false);
});

it("reads an address as its origin, and refuses what is none", () => {
	assert.equal(originOf(" mac.tail.ts.net:8443/x "), OWN);
	assert.equal(originOf("http://10.0.0.2:48740"), "http://10.0.0.2:48740");
	assert.equal(originOf(" "), "");
	for (const bad of ["https://", "a b", "https://me:pw@host", "ftp://host/x y"])
		assert.equal(originOf(bad), undefined);
});
