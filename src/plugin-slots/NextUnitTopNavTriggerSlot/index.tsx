import React from 'react';

import { PluginSlot } from '@openedx/frontend-plugin-framework';

import NextButton from '../../courseware/course/sequence/sequence-navigation/generic/NextButton';

interface Props {
  disabled: boolean;
  buttonText: string | '';
  nextLink: string;
  sequenceId: string;
  onClickHandler: () => void;
  variant: string;
  buttonStyle: string;
  isAtTop: boolean;
}

// The plugin framework composes callbacks supplied on both the child and the slot.
// Group the defaults so each handler runs once, while allowing slot overrides.
const DefaultNextButton = ({ defaults, ...overrides }: { defaults: Props } & Partial<Props>) => {
  const props = { ...defaults, ...overrides };
  // The Ulmo framework turns falsy slot props into empty strings.
  return <NextButton {...props} disabled={Boolean(props.disabled)} isAtTop={Boolean(props.isAtTop)} />;
};

export const NextUnitTopNavTriggerSlot: React.FC<Props> = ({ ...props }) => (
  <PluginSlot
    id="org.openedx.frontend.learning.next_unit_top_nav_trigger.v1"
    idAliases={['next_unit_top_nav_trigger_slot']}
    pluginProps={props}
  >
    <DefaultNextButton defaults={props} />
  </PluginSlot>
);
