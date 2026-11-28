from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.jasper import COMMANDER_USERNAME
from .permissions import is_incident_commander

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ["username", "email", "password"]

    def validate_username(self, value):
        if User.normalize_username(value).casefold() == COMMANDER_USERNAME:
            raise serializers.ValidationError("This username is reserved for the Jasper exercise.")
        return value

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        return User.objects.create_user(**validated_data)


class UserSerializer(serializers.ModelSerializer):
    is_incident_commander = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "is_staff", "is_incident_commander"]

    def get_is_incident_commander(self, user):
        return is_incident_commander(user)
