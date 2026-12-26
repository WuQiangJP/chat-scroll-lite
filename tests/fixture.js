(() => {
  'use strict';

  const ATTRIBUTE = 'data-chat-scroll-lite';
  const conversation = document.getElementById('conversation');
  const results = [];
  const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  function check(condition, label) {
    if (!condition) {
      throw new Error(label);
    }
    results.push(`PASS: ${label}`);
  }

  function fill(element, count = 24) {
    for (let index = 0; index < count; index += 1) {
      const token = document.createElement('span');
      token.className = 'token';
      element.appendChild(token);
    }
  }

  function reset() {
    conversation.replaceChildren();
  }

  function buildChatGpt(count) {
    reset();
    for (let index = 0; index < count; index += 1) {
      const turn = document.createElement('article');
      turn.dataset.turnId = String(index);
      const user = document.createElement('div');
      user.dataset.messageAuthorRole = 'user';
      const assistant = document.createElement('div');
      assistant.dataset.messageAuthorRole = 'assistant';
      fill(user);
      fill(assistant);
      turn.append(user, assistant);
      if (index === 2) {
        turn.appendChild(document.createElement('canvas'));
      }
      conversation.appendChild(turn);
    }
  }

  function buildGemini(pairs) {
    reset();
    for (let index = 0; index < pairs; index += 1) {
      const query = document.createElement('user-query');
      const response = document.createElement('model-response');
      fill(query);
      fill(response);
      if (index === 2) {
        response.appendChild(document.createElement('input'));
      }
      if (index === 3) {
        const button = document.createElement('button');
        button.id = 'focused-control';
        button.type = 'button';
        response.appendChild(button);
      }
      conversation.append(query, response);
    }
  }

  function optimizedCount() {
    return conversation.querySelectorAll(`[${ATTRIBUTE}]`).length;
  }

  async function testChatGpt() {
    buildChatGpt(13);
    const adapter = ChatScrollLiteSites.findAdapter('chatgpt.com');
    const optimizer = ChatScrollLiteCore.createOptimizer(adapter, {
      minMessages: 8,
      keepLatest: 2,
      scanDelay: 20,
    });

    optimizer.start();
    await sleep(90);
    check(optimizer.getState().lastMessageCount === 13, 'ChatGPT nested messages collapse to outer turns');
    check(optimizedCount() === 10, 'ChatGPT threshold, rich-turn exclusion and tail protection');
    check(getComputedStyle(conversation.children[0]).contentVisibility === 'auto', 'Optimizer stylesheet computes to content-visibility auto');
    check(!conversation.children[2].hasAttribute(ATTRIBUTE), 'ChatGPT canvas turn remains native');
    check(!conversation.children[11].hasAttribute(ATTRIBUTE), 'ChatGPT penultimate turn remains native');
    check(!conversation.children[12].hasAttribute(ATTRIBUTE), 'ChatGPT latest turn remains native');

    const added = document.createElement('article');
    added.dataset.turnId = '13';
    fill(added);
    conversation.appendChild(added);
    await sleep(100);
    check(optimizer.getState().lastMessageCount === 14, 'ChatGPT observes newly added turns');
    check(optimizedCount() === 11, 'ChatGPT recalculates the protected tail after growth');

    optimizer.stop();
    check(optimizedCount() === 0, 'ChatGPT disable restores every turn');
    check(!optimizer.getState().running, 'ChatGPT optimizer stops cleanly');

    buildChatGpt(3);
    optimizer.start();
    await sleep(80);
    check(optimizedCount() === 0, 'Short ChatGPT conversations stay untouched');
    optimizer.stop();
  }

  async function testGemini() {
    buildGemini(10);
    const adapter = ChatScrollLiteSites.findAdapter('gemini.google.com');
    const optimizer = ChatScrollLiteCore.createOptimizer(adapter, {
      minMessages: 8,
      keepLatest: 2,
      scanDelay: 20,
    });

    document.getElementById('focused-control').focus();
    optimizer.start();
    await sleep(90);
    check(optimizer.getState().lastMessageCount === 20, 'Gemini query and response units are detected');
    check(optimizedCount() === 16, 'Gemini rich content, focus and tail protection');
    check(!conversation.children[5].hasAttribute(ATTRIBUTE), 'Gemini input-containing response remains native');
    check(!conversation.children[7].hasAttribute(ATTRIBUTE), 'Gemini focused response remains native');
    check(!conversation.children[18].hasAttribute(ATTRIBUTE), 'Gemini penultimate unit remains native');
    check(!conversation.children[19].hasAttribute(ATTRIBUTE), 'Gemini latest unit remains native');

    optimizer.stop();
    check(optimizedCount() === 0, 'Gemini disable restores every message');
  }

  async function run() {
    try {
      check(ChatScrollLiteSites.findAdapter('chat.openai.com').id === 'chatgpt', 'Legacy ChatGPT host maps to the same adapter');
      check(ChatScrollLiteSites.findAdapter('gemini.google.com.example.invalid') === null, 'Lookalike hosts do not activate an adapter');
      await testChatGpt();
      await testGemini();
      document.documentElement.dataset.testStatus = 'pass';
    } catch (error) {
      results.push(`FAIL: ${error.message}`);
      document.documentElement.dataset.testStatus = 'fail';
    } finally {
      document.getElementById('results').textContent = results.join('\n');
    }
  }

  run();
})();
