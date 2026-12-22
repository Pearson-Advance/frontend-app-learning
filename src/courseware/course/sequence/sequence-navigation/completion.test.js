import { isCourseUnit, pendingBlocks, saveCompletion } from './completion';

const courseId = 'ccx-v1:Example+Demo+1+ccx@12';
const key = (type, id) => `ccx-block-v1:Example+Demo+1+ccx@12+type@${type}+block@${id}`;
const unitId = key('vertical', 'one');
const source = {
  courseId, unitId, lms: 'https://lms.example.org', username: 'student',
};
const html = key('html', 'one');
const video = key('video', 'two');
const problem = key('problem', 'three');
const group = key('vertical', 'child');
const excluded = key('discussion', 'excluded');
const other = key('html', 'unrelated');
const done = key('html', 'done');
const tree = {
  root: unitId,
  blocks: {
    [unitId]: { children: [html, group, excluded, done] },
    [html]: { completion: 0 },
    [group]: { completion: null, children: [video, problem, unitId] },
    [video]: { completion: 0.6 },
    [problem]: { completion: 0 },
    [excluded]: {},
    [other]: { completion: 0 },
    [done]: { completion: 1 },
  },
};

it('accepts regular course and CCX units only in the matching course run', () => {
  const regular = 'course-v1:Example+Demo+1';
  const unit = 'block-v1:Example+Demo+1+type@vertical+block@one';
  expect(isCourseUnit(regular, unit)).toBe(true);
  expect(isCourseUnit(courseId, unitId)).toBe(true);
  expect(isCourseUnit(regular, unitId)).toBe(false);
  expect(isCourseUnit(courseId, unit)).toBe(false);
  expect(isCourseUnit(regular, unit.replace('+1+', '+2+'))).toBe(false);
  expect(isCourseUnit(courseId, unitId.replace('@12+', '@13+'))).toBe(false);
  expect(isCourseUnit(courseId, 'first')).toBe(false);
  expect(isCourseUnit(undefined, undefined)).toBe(false);
});

it('keeps regular course writes separate from a CCX based on that course', async () => {
  const regular = 'course-v1:Example+Demo+1';
  const root = 'block-v1:Example+Demo+1+type@vertical+block@one';
  const child = 'block-v1:Example+Demo+1+type@video+block@two';
  const blocks = { [root]: { children: [child] }, [child]: { completion: 0 } };
  const client = { get: jest.fn().mockResolvedValue({ data: { root, blocks } }), post: jest.fn() };
  await saveCompletion(client, { ...source, courseId: regular, unitId: root });
  expect(client.post.mock.calls[0][1]).toEqual({
    course_key: regular, username: 'student', blocks: { [child]: 1 },
  });
  const mixed = { ...blocks, [root]: { children: [child, video] }, [video]: { completion: 0 } };
  expect(() => pendingBlocks({ root, blocks: mixed }, regular, root)).toThrow();
});

it('batches only eligible pending descendants of this unit for the learner', async () => {
  const client = { get: jest.fn().mockResolvedValue({ data: tree }), post: jest.fn() };
  await saveCompletion(client, source);
  expect(client.get).toHaveBeenCalledWith(`${source.lms}/api/courses/v1/blocks/${unitId}`, expect.objectContaining({
    params: {
      username: 'student', depth: 'all', requested_fields: 'completion,children', return_type: 'dict',
    },
  }));
  expect(client.post).toHaveBeenCalledWith(`${source.lms}/api/completion/v1/completion-batch`, {
    username: 'student', course_key: courseId, blocks: { [html]: 1, [video]: 1, [problem]: 1 },
  }, expect.any(Object));
});

it('rejects a wrong root, missing child or cross-CCX key before writing', () => {
  expect(() => pendingBlocks({ ...tree, root: group }, courseId, unitId)).toThrow();
  [key('video', 'missing'), html.replace('@12+', '@13+')].forEach(child => {
    const blocks = { ...tree.blocks, [unitId]: { children: [child] } };
    expect(() => pendingBlocks({ ...tree, blocks }, courseId, unitId)).toThrow();
  });
});

it('skips the write on a completed unit', async () => {
  const blocks = { ...tree.blocks, [unitId]: { children: [done, excluded] } };
  const client = { get: jest.fn().mockResolvedValue({ data: { ...tree, blocks } }), post: jest.fn() };
  await saveCompletion(client, source);
  expect(client.post).not.toHaveBeenCalled();
});

it('aborts a stalled read and prevents a late write', async () => {
  let finish;
  const client = {
    get: jest.fn(() => new Promise(resolve => { finish = resolve; })),
    post: jest.fn(),
  };
  await expect(saveCompletion(client, source, 10)).rejects.toMatchObject({ name: 'TimeoutError' });
  expect(client.get.mock.calls[0][1].signal.aborted).toBe(true);
  finish({ data: tree });
  await Promise.resolve();
  expect(client.post).not.toHaveBeenCalled();
});
