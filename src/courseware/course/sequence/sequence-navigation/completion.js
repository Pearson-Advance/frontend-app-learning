// One deadline covers both requests, including time spent waiting for authentication.
const TIMEOUT_MS = 5000;

// Keep the full course run, including the CCX suffix, when validating usage keys.
function blockPrefix(courseId) {
  if (courseId?.startsWith('course-v1:')) {
    return `block-v1:${courseId.slice('course-v1:'.length)}+type@`;
  }
  if (courseId?.startsWith('ccx-v1:')) {
    return `ccx-block-v1:${courseId.slice('ccx-v1:'.length)}+type@`;
  }
  return null;
}

export function isCourseUnit(courseId, unitId) {
  const prefix = blockPrefix(courseId);
  return Boolean(prefix && unitId?.startsWith(`${prefix}vertical+block@`));
}

export function pendingBlocks(tree, courseId, unitId) {
  if (!isCourseUnit(courseId, unitId) || tree?.root !== unitId || !tree.blocks?.[unitId]) {
    throw new Error('Unexpected unit in Blocks API response');
  }
  const prefix = blockPrefix(courseId);
  const pending = {};
  // Walk only the requested unit's descendants. Excluded and aggregate blocks
  // have no numeric completion. In particular, zero is a valid starting value.
  const visited = new Set([unitId]);
  const remaining = [...(tree.blocks[unitId].children || [])];
  while (remaining.length) {
    const key = remaining.pop();
    if (!visited.has(key)) {
      visited.add(key);
      const block = tree.blocks[key];
      if (!block || !key.startsWith(prefix)) {
        throw new Error('Invalid child in course unit');
      }
      if (Number.isFinite(block.completion) && block.completion < 1) { pending[key] = 1; }
      if (block.children) { remaining.push(...block.children); }
    }
  }
  return pending;
}

export async function saveCompletion(client, {
  lms, username, courseId, unitId,
}, timeout = TIMEOUT_MS) {
  const controller = new AbortController();
  const { signal } = controller;

  async function save() {
    const { data } = await client.get(`${lms}/api/courses/v1/blocks/${unitId}`, {
      params: {
        username, depth: 'all', requested_fields: 'completion,children', return_type: 'dict',
      },
      signal,
    });
    if (signal.aborted) { return; }
    const blocks = pendingBlocks(data, courseId, unitId);
    if (!Object.keys(blocks).length) { return; }
    await client.post(`${lms}/api/completion/v1/completion-batch`, {
      username, course_key: courseId, blocks,
    }, { signal });
  }

  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const timeoutError = new Error('Completion request timed out');
      timeoutError.name = 'TimeoutError';
      reject(timeoutError);
      controller.abort();
    }, timeout);
  });
  try {
    await Promise.race([save(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
