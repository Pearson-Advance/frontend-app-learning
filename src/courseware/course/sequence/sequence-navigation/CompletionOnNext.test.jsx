import React from 'react';
import { Factory } from 'rosie';
import {
  Link, MemoryRouter, Route, Routes, useLocation,
} from 'react-router-dom';
import { getAuthenticatedHttpClient } from '@edx/frontend-platform/auth';
import { logError } from '@edx/frontend-platform/logging';

import {
  act, fireEvent, initializeTestStore, render, screen, waitFor, within,
} from '@src/setupTest';
import UnitNavigation from './UnitNavigation';

jest.unmock('@openedx/frontend-plugin-framework');
jest.mock('@edx/frontend-platform/logging', () => ({
  ...jest.requireActual('@edx/frontend-platform/logging'),
  logError: jest.fn(),
}));

const courseId = 'ccx-v1:Example+Demo+1+ccx@12';
const key = (type, id) => `ccx-block-v1:Example+Demo+1+ccx@12+type@${type}+block@${id}`;
const sequenceId = key('sequential', 'sequence');
const unitId = key('vertical', 'one');
const nextUnit = key('vertical', 'two');
const video = key('video', 'video');
const path = id => `/course/${courseId}/${sequenceId}/${id}`;

const Location = () => <output>{useLocation().pathname}</output>;

function mount(preview = false) {
  const client = getAuthenticatedHttpClient();
  const get = jest.spyOn(client, 'get').mockResolvedValue({
    data: { root: unitId, blocks: { [unitId]: { children: [video] }, [video]: { completion: 0 } } },
  });
  const post = jest.spyOn(client, 'post');
  const onClickNext = jest.fn();
  const props = {
    courseId, sequenceId, unitId, onClickNext, onClickPrevious: jest.fn(), onNavigate: jest.fn(),
  };
  const prefix = preview ? '/preview' : '';
  render(
    <MemoryRouter initialEntries={[prefix + path(unitId)]}>
      <Location />
      <Link to="/other">Elsewhere</Link>
      <Routes>
        <Route path="/other" element={<div />} />
        <Route
          path={`${prefix}/course/:courseId/:sequenceId/:unitId`}
          element={(
            <>
              <div data-testid="top"><UnitNavigation {...props} isAtTop /></div>
              <div data-testid="bottom"><UnitNavigation {...props} isAtTop={false} /></div>
            </>
          )}
        />
      </Routes>
    </MemoryRouter>,
  );
  return { get, post, onClickNext };
}

function next(side, role = side === 'top' ? 'button' : 'link') {
  return within(screen.getByTestId(side)).getByRole(role, { name: /next/i });
}

async function init(metadata = {}, {
  gated = false, last = false, honorCode = false, tracking = true,
} = {}) {
  const block = (type, id) => Factory.build('block', { type, id }, { courseId });
  const unitBlocks = [{ ...block('vertical', unitId), graded: honorCode }];
  if (!last) {
    unitBlocks.push(block('vertical', nextUnit));
  }
  const sequenceBlock = { ...block('sequential', sequenceId), children: unitBlocks.map(unit => unit.id) };
  await initializeTestStore({
    enableCompletionTracking: { enable_completion_tracking: tracking },
    courseHomeMetadata: Factory.build('courseHomeMetadata', { id: courseId, is_enrolled: true, ...metadata }),
    courseMetadata: Factory.build('courseMetadata', { id: courseId, user_needs_integrity_signature: honorCode }),
    unitBlocks,
    sequenceBlocks: [sequenceBlock],
    sequenceMetadata: [Factory.build('sequenceMetadata', { gated_content: { gated } }, {
      courseId, unitBlocks, sequenceBlock,
    })],
  });
}

beforeEach(async () => init());

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

describe.each(['top', 'bottom'])('%s Next', side => {
  it('locks both controls and waits for one batch before moving or refreshing', async () => {
    const { get, post, onClickNext } = mount();
    let finish;
    post.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    fireEvent.click(next(side));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][1]).toMatchObject({ course_key: courseId, blocks: { [video]: 1 } });
    for (const control of ['top', 'bottom']) {
      const button = next(control, 'button');
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(screen.getByRole('status')).toHaveTextContent(path(unitId));
    expect(onClickNext).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(screen.getByRole('status')).toHaveTextContent(path(nextUnit));
    expect(onClickNext).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('logs a failed batch and navigates once', async () => {
    const { post, onClickNext } = mount();
    post.mockRejectedValue(new Error('synthetic failure'));
    fireEvent.click(next(side));
    await waitFor(() => expect(onClickNext).toHaveBeenCalledTimes(1));
    expect(logError).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(path(nextUnit));
  });

  it('keeps disabled controls inactive on the last unit', async () => {
    await init({}, { last: true });
    const { get, post, onClickNext } = mount();
    const button = next(side, 'button');
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClickNext).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ['a locked sequence', { gated: true }],
    ['a pending honor code', { honorCode: true }],
  ])('does not save progress for %s', async (label, options) => {
    await init({}, options);
    const { get, post } = mount();
    fireEvent.click(next(side));
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([false, null])('preserves navigation when LMS completion tracking is %p', async tracking => {
    await init({}, { tracking });
    const { get, post, onClickNext } = mount();
    fireEvent.click(next(side));
    expect(onClickNext).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(path(nextUnit));
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ['preview', {}, true],
    ['unenrolled', { is_enrolled: false }, false],
    ['masquerading', { original_user_is_staff: true }, false],
    ['different displayed learner', { username: 'different' }, false],
  ])('does not award completion for %s', async (label, metadata, preview) => {
    await init(metadata);
    const { get, post, onClickNext } = mount(preview);
    fireEvent.click(next(side));
    expect(onClickNext).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });
});

it('leaves a modified link click to the browser', () => {
  const { get, post, onClickNext } = mount();
  fireEvent.click(next('bottom'), { ctrlKey: true });
  expect(onClickNext).not.toHaveBeenCalled();
  expect(get).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
});

it('does not redirect a learner who navigated away during the save', async () => {
  const { post, onClickNext } = mount();
  let finish;
  post.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  fireEvent.click(next('top'));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByText('Elsewhere'));
  await act(async () => finish());
  expect(screen.getByRole('status')).toHaveTextContent('/other');
  expect(onClickNext).not.toHaveBeenCalled();
});
