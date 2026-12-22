import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { useLocation, useParams } from 'react-router-dom';
import { getConfig } from '@edx/frontend-platform';
import { getAuthenticatedHttpClient, getAuthenticatedUser } from '@edx/frontend-platform/auth';
import { logError } from '@edx/frontend-platform/logging';

import { getCoursewareOutlineSidebarSettings } from '@src/courseware/data/selectors';
import { useModel } from '@src/generic/model-store';
import { isCourseUnit, saveCompletion } from './completion';

// Both Next controls must lock immediately, even before React re-renders the other one.
const pending = new Set();
const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  listeners.forEach(listener => listener());
}

export default function useCompletionOnNext({
  disabled, isAtTop, nextLink, navigateNext,
}) {
  const location = useLocation();
  const { courseId, sequenceId, unitId } = useParams();
  const { LMS_BASE_URL: lms } = getConfig();
  const { enableCompletionTracking } = useSelector(getCoursewareOutlineSidebarSettings);
  const { isEnrolled, isMasquerading, username } = useModel('courseHomeMeta', courseId);
  const sequence = useModel('sequences', sequenceId);
  const { graded } = useModel('units', unitId);
  const { userNeedsIntegritySignature } = useModel('coursewareMeta', courseId);
  const enabled = enableCompletionTracking === true
    && location.pathname.startsWith('/course/') && isCourseUnit(courseId, unitId)
    && isEnrolled && !isMasquerading && username && username === getAuthenticatedUser()?.username
    && sequence.unitIds?.includes(unitId) && !sequence.gatedContent?.gated
    && !(graded && userNeedsIntegritySignature);

  const current = useRef(null);
  useLayoutEffect(() => {
    current.current = location;
    return () => { current.current = null; };
  }, [location]);

  const busy = useSyncExternalStore(subscribe, () => pending.has(unitId));
  const blocked = disabled || !nextLink || busy;

  async function complete(event) {
    // Preserve native link behavior when opening the destination in a new tab.
    if (!isAtTop && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
      return;
    }
    event.preventDefault();
    if (blocked || pending.has(unitId)) {
      return;
    }
    pending.add(unitId);
    notify();
    try {
      await saveCompletion(getAuthenticatedHttpClient(), {
        courseId, unitId, lms, username,
      });
    } catch (error) {
      // Avoid logging learner data, response bodies or authentication headers.
      const reason = error.response?.status || error.code || error.name;
      logError(new Error(`Unable to save unit completion on Next (${reason})`));
    } finally {
      pending.delete(unitId);
      notify();
      // The learner may have navigated elsewhere during the request.
      if (current.current === location) {
        navigateNext();
      }
    }
  }

  return { disabled: enabled ? blocked : disabled, onClick: enabled ? complete : undefined };
}
