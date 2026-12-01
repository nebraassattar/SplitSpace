"""Select an isolated database before importing the app during test collection."""
import os

os.environ['DATABASE_URL'] = 'sqlite://'
