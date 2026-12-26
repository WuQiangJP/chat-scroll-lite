# Real-site validation

Use this procedure for production-site compatibility and performance checks that offline fixtures cannot prove. Do not export or share HTML, HAR files, screenshots, or performance traces containing conversation content.

## Preparation

1. Copy the project to a local computer and load the unpacked extension in Chrome or Edge.
2. Confirm that the extension requests only `storage` and access to Gemini and ChatGPT.
3. Select one long conversation that already exhibits scrolling lag on each site, plus one short conversation as a regression control.
4. Temporarily disable other extensions that modify these sites to avoid confounding results.

## Functional comparison

Test the same browser, conversation, and approximate scroll position with optimization disabled and enabled:

- Slow scrolling, fast scrolling, scrollbar dragging, and jumping to the bottom.
- Code copying, text selection, message menus, editing, and regeneration.
- Gemini Canvas, images, formulas, and streaming responses.
- ChatGPT code blocks, tables, tool content, and streaming responses.
- Switching to a new or short conversation and confirming that no optimization attribute appears below the threshold.
- Turning optimization off in the popup and confirming that no `data-chat-scroll-lite="auto"` attributes remain.

Missing messages, broken controls, persistent scroll jumps, or generation errors are validation failures. Disable optimization and record the site, browser version, message type, and reproduction steps. Do not expand the optimization scope to work around a failure.

## Performance comparison

1. Wait until generation has completed, then reload the same long conversation.
2. Open the browser Performance panel and record approximately 10 seconds of comparable scrolling.
3. Repeat at least three times with optimization disabled and enabled.
4. Compare Long Tasks, Recalculate Style, Layout, Paint, and actual frame timing. DOM node counts alone are insufficient.
5. Report an improvement only when comparable real-site records support it. Fixture results must not be presented as real-site performance percentages.

## Acceptance criteria

- Long and short conversations on both sites show no message, interaction, or generation regressions.
- The switch restores the original rendering state.
- Long-conversation scrolling or page interaction shows a stable, repeatable improvement.
- The console contains no persistent errors or unexpectedly frequent scans attributable to this extension.
