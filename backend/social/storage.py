"""
Photo storage.

With CLOUDINARY_URL set, photos go to Cloudinary through this server, so the
Cloudinary API secret never reaches the browser. Without it (local testing)
photos are saved in backend/media/ instead.
"""
import logging
import uuid

from django.conf import settings
from django.core.files.storage import default_storage
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

log = logging.getLogger(__name__)

ALLOWED_FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


def cloudinary_enabled():
    return bool(settings.CLOUDINARY_URL)


def _check(file):
    """Reject anything that is not a real JPG, PNG or WebP under the size limit."""
    if file.size > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise ValidationError(f"Photos must be under {settings.MAX_UPLOAD_MB} MB.")
    try:
        img = Image.open(file)
        img.verify()
        fmt = img.format
    except (UnidentifiedImageError, OSError, SyntaxError):
        raise ValidationError("That file is not an image we can read. Use a JPG, PNG or WebP.")
    if fmt not in ALLOWED_FORMATS:
        raise ValidationError("Use a JPG, PNG or WebP photo.")
    file.seek(0)
    return ALLOWED_FORMATS[fmt]


def upload_image(file, *, user, kind, request=None):
    """Store an image and return (url, public_id).

    kind is "avatar" (cropped to a 512px square around the face) or "post"
    (scaled down to at most 1600px wide).
    """
    ext = _check(file)
    folder = f"{settings.CLOUDINARY_FOLDER}/{'avatars' if kind == 'avatar' else 'posts'}/{user.pk}"

    if cloudinary_enabled():
        import cloudinary
        import cloudinary.uploader

        cloudinary.reset_config()  # picks up CLOUDINARY_URL from the environment
        if kind == "avatar":
            transformation = [{"width": 512, "height": 512, "crop": "fill", "gravity": "face"}]
        else:
            transformation = [{"width": 1600, "crop": "limit"}]
        try:
            res = cloudinary.uploader.upload(
                file,
                folder=folder,
                resource_type="image",
                allowed_formats=list(ALLOWED_FORMATS.values()),
                transformation=transformation + [{"quality": "auto", "fetch_format": "auto"}],
                overwrite=False,
                unique_filename=True,
            )
        except Exception as exc:  # network trouble, bad credentials, etc.
            log.exception("Cloudinary upload failed")
            raise ValidationError("The photo could not be uploaded right now. Try again in a minute.") from exc
        return res["secure_url"], res["public_id"]

    # Local fallback: save under MEDIA_ROOT
    name = default_storage.save(f"{folder}/{uuid.uuid4().hex}.{ext}", file)
    url = settings.MEDIA_URL + name
    if request is not None:
        url = request.build_absolute_uri(url)
    return url, f"local:{name}"


def delete_images(public_ids):
    """Delete many photos at once (e.g. a whole account). Never raises."""
    ids = [p for p in public_ids if p]
    cloud = [p for p in ids if not p.startswith("local:")]
    for p in ids:
        if p.startswith("local:"):
            delete_image(p)
    if cloud and cloudinary_enabled():
        import cloudinary
        import cloudinary.api

        cloudinary.reset_config()
        for i in range(0, len(cloud), 100):  # Cloudinary takes up to 100 per call
            try:
                cloudinary.api.delete_resources(cloud[i:i + 100], resource_type="image")
            except Exception:
                log.warning("Could not delete images %s", cloud[i:i + 100], exc_info=True)


def delete_image(public_id):
    if not public_id:
        return
    try:
        if public_id.startswith("local:"):
            default_storage.delete(public_id[len("local:"):])
        elif cloudinary_enabled():
            import cloudinary
            import cloudinary.uploader

            cloudinary.reset_config()
            cloudinary.uploader.destroy(public_id, resource_type="image")
    except Exception:
        log.warning("Could not delete image %s", public_id, exc_info=True)
