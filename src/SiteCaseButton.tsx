import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Modal } from '@datadog/druids/dialogs/Modal';
import { Button } from '@datadog/druids/form/Button';
import { Spacing } from '@datadog/druids/layout/Spacing';
import { Text } from '@datadog/druids/typography/Text';

import { openSiteCase, type OpenedCase } from './cases.backend';
import { datadogOrigin } from './datadogOrigin';
import type { SiteGroup } from './siteGroups';

type SiteCaseButtonProps = {
    site: SiteGroup;
};

// Editors can open a Case Management case for a site. The backend builds the
// case text from live data and checks the editor list again.
export function SiteCaseButton({ site }: SiteCaseButtonProps) {
    const [isConfirming, setIsConfirming] = useState(false);
    const [opened, setOpened] = useState<OpenedCase | null>(null);

    const open = useMutation({
        mutationFn: () => openSiteCase(site.name),
        onSuccess: (result) => {
            setOpened(result);
            setIsConfirming(false);
        },
    });

    const close = () => {
        setIsConfirming(false);
        open.reset();
    };

    return (
        <Spacing as="div" marginBottom="md" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Button label="Open case" isTitleCased={false} onClick={() => setIsConfirming(true)} />
            {opened && (
                <Text as="span" size="sm">
                    {/* The case URL from the API points at app.datadoghq.com, so
                        build it on the Datadog site that hosts the app. */}
                    <a href={`${datadogOrigin()}/cases/${opened.key}`} target="_blank" rel="noopener noreferrer">
                        {`Case ${opened.key} opened`}
                    </a>
                </Text>
            )}
            <Modal
                isOpen={isConfirming}
                onClose={close}
                title="Open a case"
                size="sm"
                footer={
                    <Spacing as="div" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <Button label="Cancel" isTitleCased={false} onClick={close} />
                        <Button
                            label="Open case"
                            isPrimary
                            isTitleCased={false}
                            isLoading={open.isPending}
                            onClick={() => open.mutate()}
                        />
                    </Spacing>
                }
            >
                <Text as="p" size="md">
                    {`Create a case for ${site.name} in the Network Visual project (NETVIS)? It lists the site's health, ${site.alerts.length} active ${site.alerts.length === 1 ? 'alert' : 'alerts'}, unreachable devices, and devices with interfaces down, with a link back to the dashboard.`}
                </Text>
                {open.isError && (
                    <Text as="p" size="sm" variant="danger" marginTop="sm">
                        {open.error instanceof Error ? open.error.message : 'The case could not be opened.'}
                    </Text>
                )}
            </Modal>
        </Spacing>
    );
}
