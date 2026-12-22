import PropTypes from 'prop-types';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, IconButton, Icon } from '@openedx/paragon';
import {
  ArrowBack,
  ArrowForward,
  ChevronLeft,
  ChevronRight,
} from '@openedx/paragon/icons';
import { isRtl, getLocale } from '@edx/frontend-platform/i18n';

import useCompletionOnNext from '../useCompletionOnNext';
import UnitNavigationEffortEstimate from '../UnitNavigationEffortEstimate';

const NextButton = ({
  onClickHandler,
  buttonText,
  nextLink,
  variant,
  buttonStyle,
  disabled: navigationDisabled,
  hasEffortEstimate,
  isAtTop,
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navLink = pathname.startsWith('/preview') ? `/preview${nextLink}` : nextLink;
  const buttonContent = hasEffortEstimate ? (
    <UnitNavigationEffortEstimate>
      {buttonText}
    </UnitNavigationEffortEstimate>
  ) : buttonText;

  const getNextArrow = () => {
    if (isAtTop) {
      return isRtl(getLocale()) ? ArrowBack : ArrowForward;
    }
    return isRtl(getLocale()) ? ChevronLeft : ChevronRight;
  };

  const nextArrow = getNextArrow();

  const navigateNext = () => {
    navigate(navLink);
    onClickHandler();
  };
  const { disabled, onClick } = useCompletionOnNext({
    disabled: navigationDisabled, isAtTop, nextLink, navigateNext,
  });

  if (isAtTop) {
    return (
      <IconButton
        className={`${buttonStyle} icon-hover`}
        onClick={onClick || navigateNext}
        src={nextArrow}
        disabled={disabled}
        iconAs={Icon}
        alt={buttonText}
      />
    );
  }

  return (
    <Button
      variant={variant}
      className={buttonStyle}
      disabled={disabled}
      onClick={onClick || onClickHandler}
      as={disabled ? undefined : Link}
      to={disabled ? undefined : navLink}
      iconAfter={nextArrow}
    >
      {buttonContent}
    </Button>
  );
};

NextButton.defaultProps = {
  hasEffortEstimate: false,
  isAtTop: false,
};

NextButton.propTypes = {
  onClickHandler: PropTypes.func.isRequired,
  buttonText: PropTypes.string.isRequired,
  nextLink: PropTypes.string.isRequired,
  variant: PropTypes.string.isRequired,
  buttonStyle: PropTypes.string.isRequired,
  disabled: PropTypes.bool.isRequired,
  hasEffortEstimate: PropTypes.bool,
  isAtTop: PropTypes.bool,
};

export default NextButton;
