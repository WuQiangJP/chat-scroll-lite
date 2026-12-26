'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

function splitSelectors(selector) {
  return selector.split(',').map((part) => part.trim()).filter(Boolean);
}

function matchesSimple(element, selector) {
  const attributes = Array.from(selector.matchAll(/\[([^\]]+)\]/g), (match) => match[1]);
  const tagName = selector.replace(/\[[^\]]+\]/g, '').trim();
  if (tagName && element.tagName !== tagName.toUpperCase()) {
    return false;
  }

  for (const expression of attributes) {
    const prefix = expression.match(/^([^^=]+)\^="([^"]*)"$/);
    const exact = expression.match(/^([^=]+)="([^"]*)"$/);
    if (prefix) {
      const value = element.getAttribute(prefix[1]);
      if (value === null || !value.startsWith(prefix[2])) return false;
    } else if (exact) {
      if (element.getAttribute(exact[1]) !== exact[2]) return false;
    } else if (!element.hasAttribute(expression)) {
      return false;
    }
  }
  return true;
}

class FakeElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map();
    this.attributeWrites = 0;
    this.children = [];
    this.parentElement = null;
    this.ownerDocument = null;
  }

  setAttribute(name, value = '') {
    this.attributeWrites += 1;
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      const pending = [node];
      while (pending.length) {
        const current = pending.pop();
        current.ownerDocument = this.ownerDocument;
        pending.push(...current.children);
      }
      this.children.push(node);
    }
  }

  appendChild(node) {
    this.append(node);
    return node;
  }

  replaceChildren(...nodes) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this.append(...nodes);
  }

  matches(selector) {
    return splitSelectors(selector).some((part) => matchesSimple(this, part));
  }

  closest(selector) {
    let current = this;
    while (current) {
      if (current.matches(selector)) return current;
      current = current.parentElement;
    }
    return null;
  }

  contains(node) {
    if (node === this) return true;
    return this.children.some((child) => child.contains(node));
  }

  querySelectorAll(selector) {
    const found = [];
    for (const child of this.children) {
      if (child.matches(selector)) found.push(child);
      found.push(...child.querySelectorAll(selector));
    }
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }
}

const activeObservers = new Set();

class FakeMutationObserver {
  constructor(callback) {
    this.callback = callback;
  }

  observe() {
    activeObservers.add(this);
  }

  disconnect() {
    activeObservers.delete(this);
  }
}

class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement('html');
    this.body = new FakeElement('body');
    this.documentElement.ownerDocument = this;
    this.body.ownerDocument = this;
    this.documentElement.append(this.body);
    this.activeElement = this.body;
    this.selection = { isCollapsed: true, anchorNode: null };
  }

  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }

  getSelection() {
    return this.selection;
  }
}

function emitMutation() {
  for (const observer of Array.from(activeObservers)) {
    observer.callback([{ type: 'childList' }], observer);
  }
}

function resetEnvironment() {
  activeObservers.clear();
  global.document = new FakeDocument();
  global.MutationObserver = FakeMutationObserver;
  return global.document;
}

require('../src/core.js');
require('../src/sites.js');

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const optimized = () => document.querySelectorAll('[data-chat-scroll-lite]').length;
const messageAttributeWrites = () => document.body.children.reduce(
  (total, message) => total + message.attributeWrites,
  0,
);

function chatGptTurn(index, withCanvas = false) {
  const turn = new FakeElement('article');
  turn.setAttribute('data-turn-id', String(index));
  const user = new FakeElement('div');
  user.setAttribute('data-message-author-role', 'user');
  const assistant = new FakeElement('div');
  assistant.setAttribute('data-message-author-role', 'assistant');
  turn.append(user, assistant);
  if (withCanvas) turn.appendChild(new FakeElement('canvas'));
  return turn;
}

function buildChatGpt(count) {
  for (let index = 0; index < count; index += 1) {
    document.body.appendChild(chatGptTurn(index, index === 2));
  }
}

function buildGemini(pairs) {
  for (let index = 0; index < pairs; index += 1) {
    const query = new FakeElement('user-query');
    const response = new FakeElement('model-response');
    if (index === 2) response.appendChild(new FakeElement('input'));
    if (index === 3) {
      const button = new FakeElement('button');
      response.appendChild(button);
    }
    document.body.append(query, response);
  }
}

const options = { minMessages: 8, keepLatest: 2, scanDelay: 20 };

test('adapters match only exact approved hosts', () => {
  assert.equal(ChatScrollLiteSites.findAdapter('chat.openai.com').id, 'chatgpt');
  assert.equal(ChatScrollLiteSites.findAdapter('CHATGPT.COM').id, 'chatgpt');
  assert.equal(ChatScrollLiteSites.findAdapter('gemini.google.com.example.invalid'), null);
});

test('ChatGPT outer turns, rich content, growth and stop are handled', async () => {
  resetEnvironment();
  buildChatGpt(13);
  const adapter = ChatScrollLiteSites.findAdapter('chatgpt.com');
  const optimizer = ChatScrollLiteCore.createOptimizer(adapter, options);
  optimizer.start();
  await sleep(70);

  assert.equal(optimizer.getState().lastMessageCount, 13);
  assert.equal(optimized(), 10);
  assert.equal(document.body.children[2].hasAttribute('data-chat-scroll-lite'), false);
  assert.equal(document.body.children[11].hasAttribute('data-chat-scroll-lite'), false);
  assert.equal(document.body.children[12].hasAttribute('data-chat-scroll-lite'), false);

  const writesBeforeRefresh = messageAttributeWrites();
  optimizer.refresh();
  await sleep(70);
  assert.equal(messageAttributeWrites(), writesBeforeRefresh);
  assert.equal(optimized(), 10);

  document.body.appendChild(chatGptTurn(13));
  emitMutation();
  await sleep(70);
  assert.equal(optimizer.getState().lastMessageCount, 14);
  assert.equal(optimized(), 11);

  optimizer.stop();
  assert.equal(optimized(), 0);
  assert.equal(optimizer.getState().running, false);
  assert.equal(activeObservers.size, 0);
});

test('Gemini rich content, focused controls and latest messages stay native', async () => {
  resetEnvironment();
  buildGemini(10);
  const focused = document.body.children[7].children[0];
  focused.focus();
  const adapter = ChatScrollLiteSites.findAdapter('gemini.google.com');
  const optimizer = ChatScrollLiteCore.createOptimizer(adapter, options);
  optimizer.start();
  await sleep(70);

  assert.equal(optimizer.getState().lastMessageCount, 20);
  assert.equal(optimized(), 16);
  assert.equal(document.body.children[5].hasAttribute('data-chat-scroll-lite'), false);
  assert.equal(document.body.children[7].hasAttribute('data-chat-scroll-lite'), false);
  assert.equal(document.body.children[18].hasAttribute('data-chat-scroll-lite'), false);
  assert.equal(document.body.children[19].hasAttribute('data-chat-scroll-lite'), false);

  optimizer.stop();
  assert.equal(optimized(), 0);
});

test('short conversations remain untouched', async () => {
  resetEnvironment();
  buildChatGpt(3);
  const adapter = ChatScrollLiteSites.findAdapter('chatgpt.com');
  const optimizer = ChatScrollLiteCore.createOptimizer(adapter, options);
  optimizer.start();
  await sleep(60);
  assert.equal(optimized(), 0);
  optimizer.stop();
});

test('selection protection is recalculated during a scan', async () => {
  resetEnvironment();
  buildChatGpt(12);
  const selectedTurn = document.body.children[4];
  document.selection = { isCollapsed: false, anchorNode: selectedTurn.children[1] };
  const adapter = ChatScrollLiteSites.findAdapter('chatgpt.com');
  const optimizer = ChatScrollLiteCore.createOptimizer(adapter, options);
  optimizer.start();
  await sleep(60);
  assert.equal(selectedTurn.hasAttribute('data-chat-scroll-lite'), false);
  optimizer.stop();
});

test('mutation bursts are debounced until the page becomes quiet', async () => {
  resetEnvironment();
  buildChatGpt(12);
  const adapter = ChatScrollLiteSites.findAdapter('chatgpt.com');
  const optimizer = ChatScrollLiteCore.createOptimizer(adapter, {
    minMessages: 8,
    keepLatest: 2,
    scanDelay: 60,
  });
  optimizer.start();
  await sleep(30);
  const before = optimizer.getState().scanCount;

  for (let index = 0; index < 5; index += 1) {
    emitMutation();
    await sleep(30);
  }
  assert.equal(optimizer.getState().scanCount, before);
  await sleep(100);
  assert.equal(optimizer.getState().scanCount, before + 1);
  optimizer.stop();
});
