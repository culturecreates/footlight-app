import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import '../AddEvent/addEvent.css';
import { Form, Row, Col, Button, notification, Skeleton } from 'antd';
import Icon, {
  CloseCircleOutlined,
  PlusOutlined,
  InfoCircleOutlined,
  EnvironmentOutlined,
  CalendarOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDashboardContext } from '../../../hooks/useDashboardContext';
import { LeftOutlined } from '@ant-design/icons';
import OutlinedButton from '../../..//components/Button/Outlined';
import PrimaryButton from '../../../components/Button/Primary';
import OrganizationLogo from '../../../assets/icons/organization-light.svg?react';
import { featureFlags } from '../../../utils/featureFlags';
import FeatureFlag from '../../../layout/FeatureFlag/FeatureFlag';
import { entitiesClass } from '../../../constants/entitiesClass';
import Card from '../../../components/Card/Common/Event';
import { dataTypes, formCategory, formFieldValue, returnFormDataWithFields } from '../../../constants/formFields';
import { useDispatch, useSelector } from 'react-redux';
import { getUserDetails } from '../../../redux/reducer/userSlice';
import { bilingual, contentLanguageBilingual } from '../../../utils/bilingual';
import { taxonomyClass } from '../../../constants/taxonomyClass';
import { useGetAllTaxonomyQuery } from '../../../services/taxonomy';
import NoContent from '../../../components/NoContent/NoContent';
import { treeDynamicTaxonomyOptions } from '../../../components/TreeSelectOption/treeSelectOption.settings';
import { formFieldsHandler } from '../../../utils/formFieldsHandler';
import { formPayloadHandler } from '../../../utils/formPayloadHandler';
import { useAddPersonMutation, useGetPersonQuery, useUpdatePersonMutation } from '../../../services/people';
import { useAddImageMutation } from '../../../services/image';
import { PathName } from '../../../constants/pathName';
import { loadArtsDataEntity } from '../../../services/artsData';
import ArtsDataInfo from '../../../components/ArtsDataInfo/ArtsDataInfo';
import {
  artsDataLinkChecker,
  createArtsDataLink,
  addArtsdataIdentifier,
  removeArtsdataIdentifier,
} from '../../../utils/artsDataLinkChecker';
import ArtsdataReconciliationModal from '../../../components/Modal/ArtsdataReconciliation/ArtsdataReconciliationModal';
import LoadingIndicator from '../../../components/LoadingIndicator/LoadingIndicator';
import { routinghandler } from '../../../utils/roleRoutingHandler';
import { RouteLeavingGuard } from '../../../hooks/usePrompt';
import { useGetEntitiesByIdQuery } from '../../../services/entities';
import moment from 'moment';
import SelectionItem from '../../../components/List/SelectionItem';
import { setLanguageLiteralBannerDisplayStatus, setBannerDismissed } from '../../../redux/reducer/languageLiteralSlice';
import { useDebouncedLoading } from '../../../hooks/useDebouncedLoading';
import { useFallbackLanguageBanner } from '../../../hooks/useFallbackLanguageBanner';
import { useContentBackground } from '../../../hooks/useContentBackground';
import { useReadOnlyRedirect } from '../../../hooks/useReadOnlyRedirect';
import { useDynamicTaxonomyFields } from '../../../hooks/useDynamicTaxonomyFields';
import { useEntityDerivedData } from '../../../hooks/useEntityDerivedData';
import { useArtsDataLoader } from '../../../hooks/useArtsDataLoader';
import { useValidateOnOpen } from '../../../hooks/useValidateOnOpen';
import { useHandleValidationError } from '../../../hooks/useHandleValidationError';
import Alert from '../../../components/Alert';
import { adminCheckHandler } from '../../../utils/adminCheckHandler';
import { getCurrentCalendarDetailsFromUserDetails } from '../../../utils/getCurrentCalendarDetailsFromUserDetails';
import { contentLanguageKeyMap } from '../../../constants/contentLanguage';
import { isDataValid } from '../../../utils/MultiLingualFormItemSupportFunctions';
import SortableTreeSelect from '../../../components/TreeSelectOption/SortableTreeSelect';
import { buildImageCropPayload } from '../../../utils/buildImageCropPayload';
import { processImageAndSave } from '../../../utils/processImageAndSave';
import { buildSameAsArray } from '../../../utils/buildSameAsArray';
import ChangeTypeLayout from '../../../layout/ChangeTypeLayout/ChangeTypeLayout';
import ChangeType from '../../../components/ChangeType';
import i18next from 'i18next';

function CreateNewPerson() {
  const timestampRef = useRef(Date.now()).current;
  const [form] = Form.useForm();
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { currentCalendarData } = useDashboardContext();

  useContentBackground();

  const { languageLiteralBannerDisplayStatus, activeFallbackFieldsInfo } = useFallbackLanguageBanner();
  const { user } = useSelector(getUserDetails);
  const { calendarId } = useParams();
  let [searchParams] = useSearchParams();

  const personId = searchParams.get('id');
  const externalCalendarEntityId = searchParams.get('entityId');

  const artsDataId = location?.state?.data?.uri ?? null;
  const isImportingExistingEntity = location?.state?.data?.footlightId ?? false;
  const isRoutingToEventPage = location?.state?.data?.isRoutingToEventPage;
  const shouldValidateOnOpen = location?.state?.data?.shouldValidateOnOpen === true;

  const { data: personData, isLoading: personLoading } = useGetPersonQuery(
    { personId, calendarId, sessionId: timestampRef },
    { skip: personId ? false : true },
  );

  let personIdsQuery = new URLSearchParams();
  personIdsQuery.append('ids', externalCalendarEntityId);
  const { data: externalCalendarEntityData, isLoading: externalEntityLoading } = useGetEntitiesByIdQuery(
    { ids: personIdsQuery, calendarId, sessionId: timestampRef },
    { skip: externalCalendarEntityId ? false : true },
  );
  let taxonomyClassQuery = new URLSearchParams();
  taxonomyClassQuery.append('taxonomy-class', taxonomyClass.PERSON);
  const { currentData: allTaxonomyData, isLoading: taxonomyLoading } = useGetAllTaxonomyQuery({
    calendarId,
    search: '',
    taxonomyClass: decodeURIComponent(taxonomyClassQuery.toString()),
    includeConcepts: true,
    sessionId: timestampRef,
  });
  const [addPerson, { isLoading: addPersonLoading }] = useAddPersonMutation();
  const [addImage, { isLoading: imageUploadLoading }] = useAddImageMutation();
  const [updatePerson, { isLoading: updatePersonLoading }] = useUpdatePersonMutation();

  const [newEntityData, setNewEntityData] = useState(null);
  const [reconciliationModalOpen, setReconciliationModalOpen] = useState(false);
  const [reconciliationEntityData, setReconciliationEntityData] = useState(null);
  const [currentSameAs, setCurrentSameAs] = useState(undefined);
  const [imageCropOpen, setImageCropOpen] = useState(false);
  const [showDialog, setShowDialog] = useState(false);

  const calendarContentLanguage = currentCalendarData?.contentLanguage;

  const { artsData, setArtsData, artsDataLoading, getArtsData } = useArtsDataLoader(loadArtsDataEntity);

  const { derivedEntitiesData, derivedEntitiesDisplayStatus, isEntityDetailsLoading } = useEntityDerivedData({
    entityId: personId,
    calendarId,
    timestampRef,
    relatedKeys: ['events', 'people', 'organizations'],
  });

  const { dynamicFields, setAddedFields, addedFields, addFieldsHandler, scrollToSelectedField } =
    useDynamicTaxonomyFields({
      taxonomyLoading,
      allTaxonomyData,
      currentCalendarData,
      entityClass: entitiesClass.person,
      buildFieldObject: (taxonomy, requiredTaxonomies) => {
        const tooltip = contentLanguageBilingual({
          calendarContentLanguage,
          data: taxonomy?.disambiguatingDescription,
          requiredLanguageKey: i18next.language,
        });
        return {
          type: taxonomy?.id,
          fieldNames: taxonomy?.id,
          mappedField: taxonomy?.id,
          id: taxonomy?.id,
          taxonomy: false,
          disabled: false,
          isPreset: requiredTaxonomies?.includes(taxonomy?.id),
          label: contentLanguageBilingual({
            data: taxonomy?.name,
            requiredLanguageKey: i18next.language,
            calendarContentLanguage,
          }),
          ...(tooltip && { infoPopup: tooltip }),
        };
      },
    });

  let fields = formFieldsHandler(currentCalendarData?.forms, entitiesClass.person);

  const isAnyLoading = useMemo(
    () =>
      !fields ||
      personLoading ||
      taxonomyLoading ||
      isEntityDetailsLoading ||
      imageUploadLoading ||
      addPersonLoading ||
      updatePersonLoading ||
      (!!artsDataId && artsDataLoading),
    [
      fields,
      personLoading,
      taxonomyLoading,
      isEntityDetailsLoading,
      imageUploadLoading,
      addPersonLoading,
      updatePersonLoading,
      artsDataId,
      artsDataLoading,
    ],
  );

  const debouncedLoading = useDebouncedLoading(isAnyLoading);

  let formFields = currentCalendarData?.forms?.filter((form) => form?.formName === entitiesClass.person);
  let formFieldProperties = formFields?.length > 0 && formFields[0]?.formFieldProperties;
  formFields = formFields?.length > 0 && formFields[0]?.formFields;
  let externalEntityData = externalCalendarEntityData?.length > 0 && externalCalendarEntityData[0];
  externalEntityData = {
    ...externalEntityData,
    occupation: [],
  };
  let standardMandatoryFieldNames = formFieldProperties?.mandatoryFields?.standardFields?.map(
    (field) => field?.fieldName,
  );

  const calendar = getCurrentCalendarDetailsFromUserDetails(user, calendarId);

  const addUpdatePersonApiHandler = (personObj) => {
    var promise = new Promise(function (resolve, reject) {
      if (!personId || personId === '') {
        const sameAs = buildSameAsArray({
          artsData,
          artsDataId,
          isImportingExistingEntity,
          externalCalendarEntityId,
          externalEntityData,
        });
        if (sameAs !== undefined) {
          personObj = {
            ...personObj,
            sameAs,
          };
        }
        addPerson({
          data: personObj,
          calendarId,
        })
          .unwrap()
          .then((response) => {
            resolve(response?.id);
            notification.success({
              description: t('dashboard.people.createNew.addPerson.notification.addSuccess'),
              placement: 'top',
              closeIcon: <></>,
              maxCount: 1,
              duration: 3,
            });
            navigate(`${PathName.Dashboard}/${calendarId}${PathName.People}`);
          })
          .catch((errorInfo) => {
            reject();
            console.log(errorInfo);
          });
      } else {
        personObj = {
          ...personObj,
          sameAs: currentSameAs ?? personData?.sameAs,
        };
        updatePerson({
          data: personObj,
          calendarId,
          personId,
        })
          .unwrap()
          .then(() => {
            resolve(personId);
            if (isRoutingToEventPage) {
              navigate(isRoutingToEventPage);
            } else {
              notification.success({
                description: t('dashboard.people.createNew.addPerson.notification.editSuccess'),
                placement: 'top',
                closeIcon: <></>,
                maxCount: 1,
                duration: 3,
              });
              navigate(`${PathName.Dashboard}/${calendarId}${PathName.People}`);
            }
          })
          .catch((error) => {
            reject();
            console.log(error);
          });
      }
    });
    return promise;
  };

  const getValidateFieldList = useCallback(() => {
    let validateFieldList = [];

    validateFieldList = validateFieldList?.concat(
      formFields
        ?.map((field) => {
          if (field?.datatype === dataTypes.MULTI_LINGUAL) {
            const multiLingualFields = calendarContentLanguage?.map((language) => {
              return [field?.mappedField, contentLanguageKeyMap[language]];
            });

            return multiLingualFields;
          } else return field?.mappedField;
        })
        ?.flat(),
    );

    validateFieldList = validateFieldList?.concat(
      formFieldProperties?.mandatoryFields?.dynamicFields?.map((field) => ['dynamicFields', field]),
    );

    return validateFieldList;
  }, [formFields, formFieldProperties, calendarContentLanguage]);

  const handleValidationError = useHandleValidationError({
    form,
    warningKey: 'person-save-as-warning',
    errorMessageKey: 'dashboard.people.createNew.addPerson.notification.saveError',
  });

  const onSaveHandler = (event) => {
    event?.preventDefault();
    let fallbackStatus = activeFallbackFieldsInfo;
    const validateFieldList = getValidateFieldList();

    form
      .validateFields(validateFieldList, { recursive: true })
      .then(async () => {
        setShowDialog(false);
        var values = form.getFieldsValue(true);
        let personPayload = {};
        Object.keys(values)?.map((object) => {
          const initialValue = personData?.[object] || externalEntityData?.[object] || artsData?.[object];
          let payload = formPayloadHandler(
            values[object],
            object,
            formFields,
            calendarContentLanguage,
            fallbackStatus,
            initialValue,
          );
          if (payload) {
            let newKeys = Object.keys(payload);
            personPayload = {
              ...personPayload,
              ...(newKeys?.length > 0 && { [newKeys[0]]: payload[newKeys[0]] }),
            };
          }
        });
        let mainImageOptions = form.getFieldValue('mainImageOptions');
        let imageCrop = buildImageCropPayload(form.getFieldValue('imageCrop'), mainImageOptions);

        await processImageAndSave({
          values,
          calendarId,
          addImage,
          imageCrop,
          mainImageOptions,
          mainImageFile: values?.image,
          isMainImageRemoved: values?.image,
          scrollClassName: 'image',
          entityPayload: personPayload,
          saveHandler: (payload) => addUpdatePersonApiHandler(payload),
        });
      })
      .catch((error) => handleValidationError(error));
  };

  const onFieldsChange = (changedValue) => {
    if (changedValue?.length > 0 && !showDialog) {
      if (changedValue?.filter((field) => field?.touched).length > 0) {
        setShowDialog(true);
      }
    }
  };

  // Keep a local copy of sameAs so link/unlink reflect immediately in the form before saving.
  useEffect(() => {
    if (personData) setCurrentSameAs(personData?.sameAs ?? []);
  }, [personData]);

  const effectiveSameAs = currentSameAs !== undefined ? currentSameAs : personData?.sameAs;

  // Stages the link to the chosen Artsdata candidate in local state. It is persisted when the
  // user saves the form (same as any other edit), not with an immediate PATCH.
  const handleArtsdataLink = (uri) => {
    const newSameAs = addArtsdataIdentifier(effectiveSameAs, uri);
    setCurrentSameAs(newSameAs);
    getArtsData(uri);
    setReconciliationModalOpen(false);
    setShowDialog(true);
  };

  // Stages the unlink in local state. It is persisted when the user saves the form, not immediately.
  const handleArtsdataUnlink = () => {
    const newSameAs = removeArtsdataIdentifier(effectiveSameAs);
    setCurrentSameAs(newSameAs);
    setArtsData(null);
    setShowDialog(true);
  };

  // Opens the reconciliation modal, matching on the current (possibly unsaved) form values so the
  // candidate search reflects edits the admin has made but not yet saved.
  const openReconciliationModal = () => {
    const liveName = form.getFieldValue('name');
    const liveUrl = form.getFieldValue('url');
    setReconciliationEntityData({
      ...personData,
      ...(liveName ? { name: liveName } : {}),
      ...(liveUrl ? { url: liveUrl } : {}),
    });
    setReconciliationModalOpen(true);
  };

  useEffect(() => {
    if (calendarId && currentCalendarData) {
      if (personData) {
        if (routinghandler(user, calendarId, personData?.createdByUserId, null, true, personData?.id)) {
          if (personData?.image?.length > 0) {
            const mainImage = personData.image.find((image) => image?.isMain) || null;
            const imageGalleryImages = personData.image.filter((image) => !image?.isMain);

            if (mainImage) {
              form.setFieldsValue({
                imageCrop: {
                  large: {
                    x: mainImage?.large?.xCoordinate,
                    y: mainImage?.large?.yCoordinate,
                    height: mainImage?.large?.height,
                    width: mainImage?.large?.width,
                  },
                  original: {
                    entityId: mainImage?.original?.entityId ?? null,
                    height: mainImage?.original?.height,
                    width: mainImage?.original?.width,
                  },
                  thumbnail: {
                    x: mainImage?.thumbnail?.xCoordinate,
                    y: mainImage?.thumbnail?.yCoordinate,
                    height: mainImage?.thumbnail?.height,
                    width: mainImage?.thumbnail?.width,
                  },
                  mainImageOptions: {
                    credit: mainImage?.creditText,
                    altText: mainImage?.description,
                    caption: mainImage?.caption,
                  },
                },
              });
            }

            if (imageGalleryImages.length > 0) {
              const galleryImages = imageGalleryImages.map((image) => ({
                large: {
                  x: image?.large?.xCoordinate,
                  y: image?.large?.yCoordinate,
                  height: image?.large?.height,
                  width: image?.large?.width,
                },
                original: {
                  entityId: image?.original?.entityId ?? null,
                  height: image?.original?.height,
                  width: image?.original?.width,
                },
                thumbnail: {
                  x: image?.thumbnail?.xCoordinate,
                  y: image?.thumbnail?.yCoordinate,
                  height: image?.thumbnail?.height,
                  width: image?.thumbnail?.width,
                },
                imageOptions: {
                  credit: image?.creditText,
                  altText: image?.description,
                  caption: image?.caption,
                },
              }));

              form.setFieldsValue({
                multipleImagesCrop: galleryImages,
              });
            }
          }
          if (personData?.sameAs?.length > 0) {
            let sourceId = artsDataLinkChecker(personData?.sameAs);
            getArtsData(sourceId);
          }
          const personKeys = Object.keys(personData).filter((key) => {
            const value = personData[key];

            if (typeof value === 'string') {
              return value.trim() !== '';
            }

            if (Array.isArray(value)) {
              return value.length > 0;
            }

            if (typeof value === 'object' && value !== null) {
              return Object.keys(value).length > 0;
            }

            return false;
          });

          if (personKeys.length > 0) {
            setAddedFields(personKeys);
          }
        } else
          window.location.replace(
            `${window.location?.origin}${PathName.Dashboard}/${calendarId}${PathName.People}/${personId}`,
          );
      }
      if (externalCalendarEntityData?.length > 0 && externalCalendarEntityId) {
        if (externalCalendarEntityData[0]?.image?.length > 0) {
          const mainImage = externalCalendarEntityData[0].image.find((image) => image?.isMain) || null;
          const imageGalleryImages = externalCalendarEntityData[0].image.filter((image) => !image?.isMain);

          if (mainImage) {
            form.setFieldsValue({
              imageCrop: {
                large: {
                  x: mainImage?.large?.xCoordinate,
                  y: mainImage?.large?.yCoordinate,
                  height: mainImage?.large?.height,
                  width: mainImage?.large?.width,
                },
                original: {
                  entityId: mainImage?.original?.entityId ?? null,
                  height: mainImage?.original?.height,
                  width: mainImage?.original?.width,
                },
                thumbnail: {
                  x: mainImage?.thumbnail?.xCoordinate,
                  y: mainImage?.thumbnail?.yCoordinate,
                  height: mainImage?.thumbnail?.height,
                  width: mainImage?.thumbnail?.width,
                },
                mainImageOptions: {
                  credit: mainImage?.creditText,
                  altText: mainImage?.description,
                  caption: mainImage?.caption,
                },
              },
            });
          }

          if (imageGalleryImages.length > 0) {
            const galleryImages = imageGalleryImages.map((image) => ({
              large: {
                x: image?.large?.xCoordinate,
                y: image?.large?.yCoordinate,
                height: image?.large?.height,
                width: image?.large?.width,
              },
              original: {
                entityId: image?.original?.entityId ?? null,
                height: image?.original?.height,
                width: image?.original?.width,
              },
              thumbnail: {
                x: image?.thumbnail?.xCoordinate,
                y: image?.thumbnail?.yCoordinate,
                height: image?.thumbnail?.height,
                width: image?.thumbnail?.width,
              },
              imageOptions: {
                credit: image?.creditText,
                altText: image?.description,
                caption: image?.caption,
              },
            }));

            form.setFieldsValue({
              multipleImagesCrop: galleryImages,
            });
          }
        }
        if (externalCalendarEntityData[0]?.sameAs?.length > 0) {
          let sourceId = artsDataLinkChecker(externalCalendarEntityData[0]?.sameAs);
          getArtsData(sourceId);
        }
        let personKeys = Object.keys(personData || {});
        if (personKeys?.length > 0) setAddedFields(personKeys);
      }

      standardMandatoryFieldNames?.forEach((field) => {
        switch (field) {
          case 'VIDEO_URL':
            setAddedFields((addedFields) => [...addedFields, 'videoUrl']);
            break;
          case 'ADDITIONAL_LINKS':
            setAddedFields((addedFields) => [...addedFields, 'additionalLinks']);
            break;

          default:
            break;
        }
      });
    }
  }, [personLoading, currentCalendarData, externalEntityLoading]);

  useEffect(() => {
    if (addedFields?.length > 0) {
      const element = document.getElementsByClassName(scrollToSelectedField);
      element[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [addedFields]);

  useReadOnlyRedirect({ entityId: personId, entityPath: PathName.People, calendarId });

  useEffect(() => {
    const newEntityName = location?.state?.name;
    if (artsDataId) {
      getArtsData(artsDataId);
    } else if (newEntityName) {
      const name = {};
      calendarContentLanguage.forEach((language) => {
        const langKey = contentLanguageKeyMap[language];
        name[langKey] = newEntityName;
      });

      setNewEntityData({ name });
    }
  }, []);

  useValidateOnOpen({
    shouldValidateOnOpen,
    isRoutingBack: isRoutingToEventPage,
    debouncedLoading,
    getValidateFieldList,
    form,
    handleValidationError,
  });

  return !debouncedLoading ? (
    <FeatureFlag isFeatureEnabled={featureFlags.editScreenPeoplePlaceOrganization}>
      <RouteLeavingGuard isBlocking={showDialog} />

      <div className="add-edit-wrapper add-organization-wrapper">
        <Form form={form} layout="vertical" name="person" onFieldsChange={onFieldsChange}>
          <div className="sticky-header add-edit-wrapper">
            <Row gutter={[32, 2]}>
              <Col span={24}>
                <Row justify="space-between">
                  <Col>
                    <div className="button-container">
                      <Button
                        data-cy="button-person-back-to-previous"
                        type="link"
                        onClick={() => {
                          if (isRoutingToEventPage) {
                            navigate(isRoutingToEventPage);
                          } else {
                            navigate(-1);
                          }
                        }}
                        icon={<LeftOutlined style={{ marginRight: '17px' }} />}>
                        {t('dashboard.organization.createNew.search.breadcrumb')}
                      </Button>
                    </div>
                  </Col>
                  <Col>
                    <div className="add-event-button-wrap">
                      <Form.Item>
                        <PrimaryButton
                          data-cy="button-save-person"
                          label={t('dashboard.events.addEditEvent.saveOptions.save')}
                          onClick={(e) => onSaveHandler(e)}
                          disabled={addPersonLoading || imageUploadLoading || updatePersonLoading ? true : false}
                        />
                      </Form.Item>
                    </div>
                  </Col>
                </Row>
              </Col>

              <Col>
                <div className="add-edit-event-heading">
                  <h4 data-cy="heading-add-edit-person-title">
                    {personId
                      ? t('dashboard.people.createNew.addPerson.editPerson')
                      : t('dashboard.people.createNew.addPerson.newPerson')}
                  </h4>
                </div>
              </Col>
            </Row>
          </div>
          <Row gutter={[32, 24]} className="add-edit-wrapper">
            {languageLiteralBannerDisplayStatus && (
              <Col span={24} className="language-literal-banner">
                <Row>
                  <Col flex={'780px'}>
                    <Row gutter={{ xs: 8, sm: 16, md: 24, lg: 32 }}>
                      <Col span={24}>
                        <Alert
                          message={t('common.forms.languageLiterals.bannerTitle')}
                          type="info"
                          showIcon={false}
                          action={
                            <OutlinedButton
                              data-cy="button-change-interface-language"
                              size="large"
                              label={t('common.dismiss')}
                              onClick={() => {
                                dispatch(setLanguageLiteralBannerDisplayStatus(false));
                                dispatch(setBannerDismissed(true));
                              }}
                            />
                          }
                        />
                      </Col>
                    </Row>
                  </Col>
                </Row>
              </Col>
            )}
            {fields?.map((section, index) => {
              if (section?.length > 0)
                return (
                  <Card
                    marginResponsive="0px"
                    title={section[0]?.category !== formCategory.PRIMARY && section[0]?.category}
                    key={index}>
                    <>
                      {section[0]?.category === formCategory.PRIMARY &&
                        (personId || artsDataLinkChecker(artsData?.sameAs)) && (
                          <Row>
                            <Col span={24}>
                              <p className="add-entity-label" data-cy="para-person-datasource-title">
                                {t('dashboard.people.createNew.addPerson.dataSource')}
                              </p>
                            </Col>
                            <Col span={24}>
                              {artsDataLoading ? (
                                <div style={{ padding: '12px 0' }}>
                                  <Skeleton
                                    active
                                    paragraph={{ rows: 1, width: '100%' }}
                                    title={false}
                                    style={{ width: '100%' }}
                                  />
                                </div>
                              ) : artsDataLinkChecker(effectiveSameAs) || artsDataLinkChecker(artsData?.sameAs) ? (
                                <div className="artsdata-link-row">
                                  <div className="artsdata-link-row-info">
                                    <ArtsDataInfo
                                      artsDataLink={createArtsDataLink(
                                        artsDataLinkChecker(effectiveSameAs) || artsDataLinkChecker(artsData?.sameAs),
                                      )}
                                      name={contentLanguageBilingual({
                                        data: artsData?.name,
                                        interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                        calendarContentLanguage: calendarContentLanguage,
                                      })}
                                      disambiguatingDescription={contentLanguageBilingual({
                                        data: artsData?.disambiguatingDescription,
                                        interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                        calendarContentLanguage: calendarContentLanguage,
                                      })}
                                    />
                                  </div>
                                  {personId && (
                                    <OutlinedButton
                                      label={t('dashboard.reconciliation.unlink')}
                                      size="middle"
                                      onClick={handleArtsdataUnlink}
                                      data-cy="button-unlink-artsdata"
                                    />
                                  )}
                                </div>
                              ) : (
                                personId && (
                                  <div className="artsdata-link-row artsdata-link-row--empty">
                                    <span className="artsdata-link-empty-label" data-cy="span-link-artsdata-label">
                                      {t('dashboard.reconciliation.linkWithArtsdata')}
                                    </span>
                                    <OutlinedButton
                                      label={t('dashboard.reconciliation.link')}
                                      size="middle"
                                      onClick={openReconciliationModal}
                                      data-cy="button-open-reconciliation"
                                    />
                                  </div>
                                )
                              )}
                            </Col>
                            {(artsDataLinkChecker(effectiveSameAs) || artsDataLinkChecker(artsData?.sameAs)) && (
                              <Col span={24}>
                                <div style={{ display: 'inline' }}>
                                  <span className="add-event-date-heading" data-cy="span-person-question-part-one">
                                    {t('dashboard.people.createNew.addPerson.question.firstPart')}
                                  </span>
                                  <span
                                    data-cy="span-person-question-part-two"
                                    className="add-event-date-heading"
                                    style={{
                                      color: '#1b3de6',
                                      textDecoration: 'underline',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                    onClick={() => {
                                      navigate(
                                        `${PathName.Dashboard}/${calendarId}${PathName.People}${PathName.Search}`,
                                      );
                                    }}>
                                    {t('dashboard.people.createNew.addPerson.question.secondPart')}
                                  </span>
                                  <span className="add-event-date-heading" data-cy="span-person-question-part-three">
                                    {t('dashboard.people.createNew.addPerson.question.thirdPart')}
                                  </span>
                                </div>
                              </Col>
                            )}
                            <Col span={24}>
                              <div>
                                <br />
                              </div>
                            </Col>
                          </Row>
                        )}
                      {section?.map((field) => {
                        return formFieldValue?.map((formField, index) => {
                          if (formField?.type === field.type) {
                            return returnFormDataWithFields({
                              field,
                              formField,
                              allTaxonomyData,
                              user,
                              isImportedEntity: artsDataId || externalCalendarEntityId,
                              calendarContentLanguage,
                              entityId: personId,
                              entityData: personData
                                ? personData
                                : artsDataId
                                ? artsData
                                : externalCalendarEntityId && externalCalendarEntityData?.length > 0
                                ? externalEntityData
                                : newEntityData,
                              index,
                              t,
                              adminCheck: adminCheckHandler({ calendar, user }),
                              currentCalendarData,
                              imageCropOpen,
                              setImageCropOpen,
                              form,
                              style: {
                                display: !field?.isPreset
                                  ? !addedFields?.includes(field?.mappedField)
                                    ? 'none'
                                    : ''
                                  : '',
                              },
                              mandatoryFields: formFieldProperties?.mandatoryFields?.standardFields ?? [],
                              adminOnlyFields: formFieldProperties?.adminOnlyFields?.standardFields ?? [],
                              setShowDialog,
                            });
                          }
                        });
                      })}
                      {section[0]?.category === formCategory.PRIMARY &&
                        allTaxonomyData?.data?.map((taxonomy, index) => {
                          if (taxonomy?.isDynamicField) {
                            let initialValues;
                            personData?.dynamicFields?.forEach((dynamicField) => {
                              if (taxonomy?.id === dynamicField?.taxonomyId) initialValues = dynamicField?.conceptIds;
                            });

                            const requiredFlag = dynamicFields.find(
                              (field) => field?.fieldNames === taxonomy?.id,
                            )?.isPreset;

                            if (artsDataId || externalCalendarEntityId || !personId) {
                              taxonomy?.concept?.forEach((concept) => {
                                if (concept?.isDefault) {
                                  initialValues = Array.isArray(initialValues)
                                    ? [...initialValues, concept?.id]
                                    : [concept?.id];
                                }
                              });
                            }

                            const shouldShowField =
                              requiredFlag ||
                              addedFields?.includes(taxonomy?.id) ||
                              (initialValues && initialValues?.length > 0);

                            const displayFlag = !shouldShowField;

                            return (
                              <Form.Item
                                key={index}
                                name={['dynamicFields', taxonomy?.id]}
                                className={taxonomy?.id}
                                data-cy={`form-item-person-dynamic-fields-${index}`}
                                label={bilingual({
                                  data: taxonomy?.name,
                                  interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                })}
                                style={{ display: displayFlag && 'none' }}
                                initialValue={initialValues}
                                rules={[
                                  {
                                    required: formFieldProperties?.mandatoryFields?.dynamicFields?.includes(
                                      taxonomy?.id,
                                    ),
                                    message: t('common.validations.informationRequired'),
                                  },
                                ]}
                                hidden={
                                  taxonomy?.isAdminOnly ? (adminCheckHandler({ calendar, user }) ? false : true) : false
                                }>
                                <SortableTreeSelect
                                  setShowDialog={setShowDialog}
                                  dataCy={`tag-person-dynamic-field`}
                                  form={form}
                                  draggable
                                  fieldName={['dynamicFields', taxonomy?.id]}
                                  data-cy={`treeselect-person-dynamic-fields-${index}`}
                                  allowClear
                                  treeDefaultExpandAll
                                  notFoundContent={<NoContent />}
                                  clearIcon={<CloseCircleOutlined style={{ color: '#1b3de6', fontSize: '14px' }} />}
                                  treeData={treeDynamicTaxonomyOptions(
                                    taxonomy?.concept,
                                    user,
                                    calendarContentLanguage,
                                  )}
                                />
                              </Form.Item>
                            );
                          }
                        })}
                    </>
                    <>
                      <ChangeTypeLayout>
                        {(() => {
                          const nonPresetFields = section?.filter((field) => !field?.isPreset) || [];
                          const hasNonPresetFields = nonPresetFields.length > 0;
                          const nonPresetDynamicFields = dynamicFields?.filter((field) => !field?.isPreset);

                          const hasUnaddedFields = nonPresetFields.some(
                            (field) => !addedFields?.includes(field?.mappedField),
                          );

                          const hasInitialValueInAllNonRequiredDynamicField = nonPresetDynamicFields?.every((field) =>
                            personData?.dynamicFields?.some(
                              (dynamicField) =>
                                field?.id === dynamicField?.taxonomyId && dynamicField?.conceptIds?.length > 0,
                            ),
                          );

                          const allDynamicFieldsAdded = dynamicFields
                            .map((field) => field.mappedField)
                            .every((fieldName) => addedFields?.includes(fieldName));

                          return hasNonPresetFields || nonPresetDynamicFields.length ? (
                            <Form.Item
                              label={t('dashboard.organization.createNew.addOrganization.addMoreDetails')}
                              style={{ lineHeight: '2.5' }}>
                              {hasUnaddedFields ||
                              !(allDynamicFieldsAdded || hasInitialValueInAllNonRequiredDynamicField) ? (
                                [...section, ...dynamicFields]?.map((field) => {
                                  let initialValues;
                                  personData?.dynamicFields?.forEach((dynamicField) => {
                                    if (field?.id === dynamicField?.taxonomyId)
                                      initialValues = dynamicField?.conceptIds;
                                  });

                                  if (artsDataId || externalCalendarEntityId || !personId) {
                                    allTaxonomyData?.data?.forEach((taxonomy) => {
                                      if (field?.id === taxonomy?.id) {
                                        taxonomy?.concept?.forEach((concept) => {
                                          if (concept?.isDefault) {
                                            initialValues = Array.isArray(initialValues)
                                              ? [...initialValues, concept?.id]
                                              : [concept?.id];
                                          }
                                        });
                                      }
                                    });
                                  }

                                  if (
                                    !addedFields?.includes(field?.mappedField) &&
                                    !field?.isPreset &&
                                    !(initialValues && initialValues?.length > 0)
                                  )
                                    return (
                                      <ChangeType
                                        key={field?.mappedField}
                                        primaryIcon={<PlusOutlined />}
                                        disabled={false}
                                        label={contentLanguageBilingual({
                                          data: field?.label,
                                          requiredLanguageKey: i18next.language,
                                          calendarContentLanguage: calendarContentLanguage,
                                        })}
                                        promptText={contentLanguageBilingual({
                                          data: field?.infoPopup,
                                          requiredLanguageKey: i18next.language,
                                          calendarContentLanguage: calendarContentLanguage,
                                        })}
                                        secondaryIcon={<InfoCircleOutlined />}
                                        onClick={() => addFieldsHandler(field?.mappedField)}
                                      />
                                    );
                                })
                              ) : (
                                <NoContent label={t('dashboard.events.addEditEvent.allDone')} />
                              )}
                            </Form.Item>
                          ) : null;
                        })()}
                      </ChangeTypeLayout>
                    </>
                  </Card>
                );
            })}
            {derivedEntitiesDisplayStatus && (
              <Card marginResponsive="0px">
                <div className="associated-with-section">
                  <h5 className="associated-with-section-title">
                    {t('dashboard.organization.createNew.addOrganization.associatedEntities.title')}
                  </h5>
                  {derivedEntitiesData?.places?.length > 0 && (
                    <div>
                      <p className="associated-with-title">
                        {t('dashboard.organization.createNew.addOrganization.associatedEntities.place')}
                        <div className="associated-with-cards-wrapper">
                          {derivedEntitiesData?.places?.map((place) => {
                            <SelectionItem
                              key={place._id}
                              name={
                                isDataValid(place?.name)
                                  ? contentLanguageBilingual({
                                      data: place?.name,
                                      interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                      calendarContentLanguage: calendarContentLanguage,
                                    })
                                  : typeof place?.name === 'string' && place?.name
                              }
                              icon={<EnvironmentOutlined style={{ color: '#607EFC' }} />}
                              calendarContentLanguage={calendarContentLanguage}
                              bordered
                              itemWidth="100%"
                            />;
                          })}
                        </div>
                      </p>
                    </div>
                  )}
                  {derivedEntitiesData?.organizations?.length > 0 && (
                    <div>
                      <p className="associated-with-title">
                        {t('dashboard.organization.createNew.addOrganization.associatedEntities.organizations')}
                        <div className="associated-with-cards-wrapper">
                          {derivedEntitiesData?.organizations?.map((org) => {
                            return (
                              <SelectionItem
                                key={org._id}
                                name={
                                  isDataValid(org?.name)
                                    ? contentLanguageBilingual({
                                        data: org?.name,
                                        interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                        calendarContentLanguage: calendarContentLanguage,
                                      })
                                    : typeof org?.name === 'string' && org?.name
                                }
                                icon={
                                  <Icon
                                    component={OrganizationLogo}
                                    style={{ color: '#607EFC', fontSize: '18px' }}
                                    data-cy="organization-logo"
                                  />
                                }
                                calendarContentLanguage={calendarContentLanguage}
                                bordered
                                itemWidth="100%"
                              />
                            );
                          })}
                        </div>
                      </p>
                    </div>
                  )}
                  {derivedEntitiesData?.events?.length > 0 && (
                    <div>
                      <p className="associated-with-title">
                        {t('dashboard.organization.createNew.addOrganization.associatedEntities.events')}
                        <div className="associated-with-cards-wrapper">
                          {derivedEntitiesData?.events?.map((event) => {
                            return (
                              <SelectionItem
                                key={event._id}
                                name={
                                  isDataValid(event?.name)
                                    ? contentLanguageBilingual({
                                        data: event?.name,
                                        interfaceLanguage: user?.interfaceLanguage?.toLowerCase(),
                                        calendarContentLanguage: calendarContentLanguage,
                                      })
                                    : typeof event?.name === 'string' && event?.name
                                }
                                icon={<CalendarOutlined style={{ color: '#607EFC' }} />}
                                description={moment(event.startDateTime).format('YYYY-MM-DD')}
                                calendarContentLanguage={calendarContentLanguage}
                                bordered
                                itemWidth="100%"
                              />
                            );
                          })}
                        </div>
                      </p>
                    </div>
                  )}
                </div>
                <></>
              </Card>
            )}
          </Row>
        </Form>
        {reconciliationModalOpen && (
          <ArtsdataReconciliationModal
            open={reconciliationModalOpen}
            onCancel={() => setReconciliationModalOpen(false)}
            onLink={handleArtsdataLink}
            entityClass={entitiesClass.person}
            entityData={reconciliationEntityData ?? personData}
            calendarContentLanguage={calendarContentLanguage}
            interfaceLanguage={user?.interfaceLanguage}
          />
        )}
      </div>
    </FeatureFlag>
  ) : (
    <div style={{ height: '500px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <LoadingIndicator data-cy="loading-indicator-person" />
    </div>
  );
}

export default CreateNewPerson;
